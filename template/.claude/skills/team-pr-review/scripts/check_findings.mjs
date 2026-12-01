#!/usr/bin/env node
/**
 * Findings-file validator for the team-pr-review skill.
 *
 * Checks a findings file (i.e., a review's structured output, or the find
 * pass's candidates file) against the strict schema, where "strict" means that
 * every key is always present, and null means "none" or "doesn't apply". The
 * severity and noise rules come from references/severity-and-noise.md.
 *
 * The schema is defined by TOP_LEVEL_FIELDS and FINDING_FIELDS in
 * findings.mjs, as well as the cross-field rules below. An empty findings
 * array indicates a clean review (i.e., "no findings").
 *
 * A finding may cite a norm (norm_id) only when the norm's status is active
 * and its applies field includes review. The CLI reads the norms from every
 * topic file in .claude/review-knowledge/norms/ (see the learn-from-reviews
 * skill's references/norm-format.md), and exits 2 if any norm entry there is
 * malformed.
 *
 * Modes:
 *   github      a review to post: at most 8 inline findings and 2 nits, no
 *               let_go or verdict
 *   local       a local report: the same caps, let_go and verdict allowed
 *   candidates  the find pass's output: no caps, no let_go or verdict
 *
 * Usage:
 *   node .claude/skills/team-pr-review/scripts/check_findings.mjs \
 *     --mode <github|local|candidates> [--json] <file.json>
 *
 * Exit codes: 0 = valid, 1 = broken rules, 2 = usage/IO error or malformed
 * norms.
 */
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

import {
  FINDING_FIELDS,
  SIDE,
  Severity,
  TOP_LEVEL_FIELDS,
  isNonEmptyString,
  isPlainObject,
  isPositiveInteger,
} from "./findings.mjs";
import { placeFindings } from "./review_format.mjs";

const MODES = ["github", "local", "candidates"];
const CAPPED_MODES = ["github", "local"];

const COMMENT_CAP = 8;
const NIT_CAP = 2;
const NOTE_MAX_WORDS = 25;

const NORMS_DIR = path.join(
  import.meta.dirname,
  "../../../review-knowledge/norms",
);
// A heading that looks like a norm's, whatever follows the ID
const NORM_LIKE_HEADING = /^### ([a-z]+-\d+)\b/;
const NORM_HEADING = /^### ([a-z]+-\d+) — /;
const NORM_STATUS_LINE =
  /^- status: ([^\s·]+) · (?:confidence: [^\s·]+ · )?applies: ([^\s·]+)/;

const USAGE =
  "usage: node check_findings.mjs --mode <github|local|candidates> [--json] <file.json>";

/**
 * @typedef {object} Norm
 * @property {string} status as written, e.g. "active", "contested", "retired"
 * @property {string} applies as written, e.g. "review", "authoring",
 *   "review+authoring"
 *
 * @typedef {object} Violation
 * @property {string} rule the broken rule's ID
 * @property {string} at where, e.g. `findings[2].norm_id`, `note`, or "" for
 *   the whole document
 * @property {string} message
 */

/* The generic walker */
// JSON-escapes a value so that, printed, it outputs on a single line
function showInFull(value) {
  return JSON.stringify(value) ?? String(value);
}

function show(value) {
  const shown = showInFull(value);

  return shown.length > 40 ? `${shown.slice(0, 37)}...` : shown;
}

function fieldError(object, key, field, options) {
  if (!Object.hasOwn(object, key)) {
    return `missing key "${key}"; every key is required (null indicates none)`;
  }

  const value = object[key];
  const { appliesWhen } = field;

  if (appliesWhen?.knownWhen?.(object) === false) {
    return null;
  }

  if (appliesWhen?.test?.(object, options) === false) {
    return value === null
      ? null
      : `must be null unless ${appliesWhen.text}, got ${show(value)}`;
  }

  if (value === null) {
    if (field.nullable) {
      return null;
    }

    const when = appliesWhen !== undefined ? ` when ${appliesWhen.text}` : "";

    return `must be ${field.type.expected}${when}, not null`;
  }

  if (!field.type.test(value)) {
    const orNull = field.nullable ? " or null" : "";

    return `must be ${field.type.expected}${orNull}, got ${show(value)}`;
  }

  return null;
}

function checkFields(object, fields, location, options) {
  const errors = [];

  for (const [key, field] of Object.entries(fields)) {
    const message = fieldError(object, key, field, options);
    if (message !== null) {
      errors.push({ rule: key, at: location(key), message });
    }
  }

  for (const key of Object.keys(object)) {
    if (!Object.hasOwn(fields, key)) {
      errors.push({
        rule: "unknown_key",
        at: location(key),
        message: `unknown key ${show(key)}; the schema is strict`,
      });
    }
  }

  return errors;
}

// Sorts one object's results into table order; unknown keys come last
function inFieldOrder(errors, fields, location) {
  const order = Object.keys(fields).map(location);

  function rank(result) {
    const index = order.indexOf(result.at);

    return index === -1 ? order.length : index;
  }

  return errors.toSorted((a, b) => rank(a) - rank(b));
}

/* Cross-field rules */
function checkNoteLength(doc) {
  if (!isNonEmptyString(doc.note)) {
    return [];
  }

  const count = doc.note.trim().split(/\s+/).length;
  if (count <= NOTE_MAX_WORDS) return [];

  return [
    {
      rule: "note",
      at: "note",
      message:
        `${count} words; the clean verdict allows one sentence of at most ` +
        `${NOTE_MAX_WORDS} words`,
    },
  ];
}

function checkLineRange(finding, location) {
  const { line, start_line: startLine } = finding;
  if (!isPositiveInteger(startLine)) {
    return [];
  }

  if (line === null) {
    return [
      {
        rule: "start_line",
        at: location("start_line"),
        message: "must be null when line is null (i.e., a body finding)",
      },
    ];
  }

  if (isPositiveInteger(line) && startLine >= line) {
    return [
      {
        rule: "start_line",
        at: location("start_line"),
        message: `must be less than line (${line}), got ${startLine}`,
      },
    ];
  }

  return [];
}

function checkSide(finding, location) {
  const { line, side } = finding;
  if (side !== null && !SIDE.test(side)) {
    return [];
  }

  if (isPositiveInteger(line) && side === null) {
    return [
      {
        rule: "side",
        at: location("side"),
        message: "must be RIGHT or LEFT when line is set (LEFT for deleted)",
      },
    ];
  }

  if (line === null && side !== null) {
    return [
      {
        rule: "side",
        at: location("side"),
        message: "must be null when line is null (i.e., a body finding)",
      },
    ];
  }

  return [];
}

function checkNormId(finding, location, norms) {
  const { norm_id: normId } = finding;
  if (!isNonEmptyString(normId)) {
    return [];
  }

  const norm = norms.get(normId);
  const message = normIdError(normId, norm);
  if (message === null) {
    return [];
  }

  return [{ rule: "norm_id", at: location("norm_id"), message }];
}

function normIdError(normId, norm) {
  if (norm === undefined) {
    return `${show(normId)} is not a known norm`;
  }

  if (norm.status !== "active") {
    return (
      `${show(normId)} is ${show(norm.status)}; only active norms may back ` +
      "a finding"
    );
  }

  if (!norm.applies.split("+").includes("review")) {
    return (
      `${show(normId)} applies to ${show(norm.applies)} only; a review may ` +
      "not cite it"
    );
  }

  return null;
}

function checkCaps(findings, mode) {
  if (!CAPPED_MODES.includes(mode)) {
    return [];
  }

  const errors = [];

  // Only inline findings count towards the cap; the review body is uncapped
  const { inline } = placeFindings(findings.filter(isPlainObject));

  if (inline.length > COMMENT_CAP) {
    errors.push({
      rule: "comment_cap",
      at: "findings",
      message:
        `${inline.length} inline findings; at most ${COMMENT_CAP} per ` +
        "review: keep by severity, drop from the bottom",
    });
  }

  const nits = findings.filter(
    (finding) => isPlainObject(finding) && finding.severity === Severity.NIT,
  );

  if (nits.length > NIT_CAP) {
    errors.push({
      rule: "nit_cap",
      at: "findings",
      message:
        `${nits.length} nits; at most ${NIT_CAP} per review: keep the ones ` +
        "that matter most and drop the rest",
    });
  }

  return errors;
}

/* Checks */
function topLevelAt(key) {
  return key;
}

function checkFinding(finding, index, options) {
  if (!isPlainObject(finding)) {
    return [
      {
        rule: "findings",
        at: `findings[${index}]`,
        message: `each finding must be an object, got ${show(finding)}`,
      },
    ];
  }

  function location(key) {
    return `findings[${index}].${key}`;
  }

  const errors = [
    ...checkFields(finding, FINDING_FIELDS, location, options),
    ...checkLineRange(finding, location),
    ...checkSide(finding, location),
    ...checkNormId(finding, location, options.norms),
  ];

  return inFieldOrder(errors, FINDING_FIELDS, location);
}

/**
 * Checks a parsed findings file.
 *
 * `mode` is "github", "local" or "candidates"; `norms` is a
 * `Map<string, Norm>` from norm ID to norm, as in the `norms` property
 * returned by `parseNorms()` and `readNorms()`.
 *
 * @returns {Violation[]} in document order; an empty array means the file is
 *   valid
 */
export function runChecks(doc, { mode, norms }) {
  if (!isPlainObject(doc)) {
    return [
      {
        rule: "invalid_schema",
        at: "",
        message: `the document must be a JSON object, got ${show(doc)}`,
      },
    ];
  }

  const options = { mode, norms };
  const errors = inFieldOrder(
    [
      ...checkFields(doc, TOP_LEVEL_FIELDS, topLevelAt, options),
      ...checkNoteLength(doc),
    ],
    TOP_LEVEL_FIELDS,
    topLevelAt,
  );

  if (!Array.isArray(doc.findings)) {
    return errors;
  }

  doc.findings.forEach((finding, index) => {
    errors.push(...checkFinding(finding, index, options));
  });

  return [...errors, ...checkCaps(doc.findings, mode)];
}

function normHeading(line) {
  const id = line.match(NORM_LIKE_HEADING)?.[1];
  if (id === undefined) {
    return null;
  }

  return { id, wellFormed: NORM_HEADING.test(line) };
}

/**
 * Reads one norms topic file (e.g., review-knowledge/norms/ecto.md). A norm is
 * a `### <topic>-NNN — ` heading directly followed by its
 * `- status: … · applies: …` line; anything else (e.g. frontmatter, other
 * headings, domain facts) is skipped.
 *
 * @returns {{ norms: Map<string, Norm>, malformed: string[] }} `norms` maps
 *   each norm ID to its norm; `malformed` lists, in file order, the IDs of
 *   headings that look like a norm's (i.e., `### <topic>-NNN`) but are not one,
 *   e.g., a wrong dash or no status line directly below
 */
export function parseNorms(markdown) {
  const norms = new Map();
  const malformed = [];
  let heading = null;

  for (const line of markdown.split(/\r?\n/)) {
    if (heading !== null) {
      const match = heading.wellFormed ? line.match(NORM_STATUS_LINE) : null;
      if (match === null) {
        malformed.push(heading.id);
      } else {
        norms.set(heading.id, { status: match[1], applies: match[2] });
      }
    }

    heading = normHeading(line);
  }

  if (heading !== null) {
    malformed.push(heading.id);
  }

  return { norms, malformed };
}

/**
 * Reads every `*.md` topic file in `dir`, in sorted order, with
 * `parseNorms()`; on a duplicate norm ID, the later file wins. `fs` errors
 * propagate.
 *
 * @returns {{
 *   norms: Map<string, Norm>,
 *   malformed: { file: string, id: string }[],
 * }} `file` is the topic file's name
 */
export function readNorms(dir) {
  const norms = new Map();
  const malformed = [];
  const topics = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith(".md"))
    .toSorted();

  for (const file of topics) {
    const parsed = parseNorms(fs.readFileSync(path.join(dir, file), "utf8"));
    for (const [id, norm] of parsed.norms) {
      norms.set(id, norm);
    }
    for (const id of parsed.malformed) {
      malformed.push({ file, id });
    }
  }

  return { norms, malformed };
}

/* CLI */
function cliError(message) {
  console.error(message);

  return 2;
}

function main(args) {
  let parsed;

  try {
    parsed = parseArgs({
      args,
      options: { mode: { type: "string" }, json: { type: "boolean" } },
      allowPositionals: true,
    });
  } catch (error) {
    return cliError(`${error.message}\n${USAGE}`);
  }

  const { mode, json = false } = parsed.values;
  const [file, ...extra] = parsed.positionals;

  if (file === undefined || file === "") {
    return cliError(`missing findings file\n${USAGE}`);
  }
  if (extra.length > 0) {
    return cliError(`expected one file\n${USAGE}`);
  }
  if (mode === undefined) {
    return cliError(`missing --mode\n${USAGE}`);
  }
  if (!MODES.includes(mode)) {
    return cliError(`unknown mode "${mode}"\n${USAGE}`);
  }

  let source;
  try {
    source = fs.readFileSync(file, "utf8");
  } catch (error) {
    return cliError(`cannot read ${file}: ${error.message}`);
  }

  let doc;
  try {
    doc = JSON.parse(source);
  } catch (error) {
    // Node's message quotes the file's raw text, newlines and all
    return cliError(`invalid JSON in ${file}: ${showInFull(error.message)}`);
  }

  let norms;
  let malformed;
  try {
    ({ norms, malformed } = readNorms(NORMS_DIR));
  } catch (error) {
    return cliError(`cannot read ${NORMS_DIR}: ${error.message}`);
  }

  if (malformed.length > 0) {
    const entries = malformed
      .map(({ file, id }) => `${show(file)} ${show(id)}`)
      .join(", ");

    return cliError(`malformed norm entries in ${NORMS_DIR}: ${entries}`);
  }

  if (norms.size === 0) {
    return cliError(`${NORMS_DIR} has no norms`);
  }

  const findings = runChecks(doc, { mode, norms });

  if (json) {
    console.log(JSON.stringify({ mode, findings }, null, 2));
  } else if (findings.length === 0) {
    console.log(`ok: ${file} is a valid ${mode} findings file`);
  } else {
    const error_noun = findings.length === 1 ? "error" : "errors";
    console.log(`${findings.length} ${error_noun} in ${file} [${mode} mode]:`);
    for (const { rule, at, message } of findings) {
      // An unknown key's at property holds the raw key: escape it unless it is
      // printable ASCII
      const where = /^[\x20-\x7e]*$/.test(at) ? at : show(at);
      console.log(
        `  ${rule} at ${where === "" ? "(document)" : where}: ${message}`,
      );
    }
  }

  return findings.length === 0 ? 0 : 1;
}

// Run main() only when this file is the entry point; import.meta.filename has
// its symlinks resolved, so argv[1] is also resolved before comparing.
if (
  process.argv[1] !== undefined &&
  fs.realpathSync(process.argv[1]) === import.meta.filename
) {
  process.exitCode = main(process.argv.slice(2));
}
