/**
 * Tests for check_findings.mjs, the findings-file validator.
 *
 * Usage:
 *   node --test '.claude/skills/team-pr-review/scripts/*.test.mjs'
 */
import { describe, test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { runChecks, parseNorms, readNorms } from "./check_findings.mjs";
import {
  bodyOnly,
  doc,
  docWith,
  finding,
  important,
  nit,
} from "./findings.fixture.mjs";

const SCRIPT = path.join(import.meta.dirname, "check_findings.mjs");
const NORMS_DIR = path.join(
  import.meta.dirname,
  "../../../review-knowledge/norms",
);

const NORMS = new Map([
  ["elixir-001", { status: "active", applies: "review+authoring" }],
  ["ecto-006", { status: "contested", applies: "review" }],
  ["ecto-001", { status: "retired", applies: "review" }],
  ["testing-001", { status: "active", applies: "authoring" }],
  ["process-001", { status: "active", applies: "review" }],
]);

function without(obj, key) {
  const { [key]: _, ...rest } = obj;

  return rest;
}

function words(n) {
  return Array.from({ length: n }, () => "word").join(" ");
}

function questions(n) {
  return Array.from({ length: n }, (_, i) => finding({ line: i + 1 }));
}

function nits(n) {
  return Array.from({ length: n }, (_, i) => nit({ line: i + 1 }));
}

function brokenRules(results) {
  return results.map((b) => ({ rule: b.rule, at: b.at }));
}

function brokenRulesFor(results, rule) {
  return brokenRules(results.filter((b) => b.rule === rule));
}

// Writes <normsDir>/<topic>.md, creating normsDir if needed
function writeTopic(normsDir, topic, content) {
  fs.mkdirSync(normsDir, { recursive: true });
  fs.writeFileSync(path.join(normsDir, `${topic}.md`), content);
}

/* One case per rule violation */
const cases = [
  // invalid_schema, findings, unknown_key
  {
    name: "doc is an array",
    mode: "github",
    doc: [finding()],
    rule: "invalid_schema",
    at: "",
  },
  {
    name: "findings not an array",
    mode: "github",
    doc: doc({ findings: finding() }),
    rule: "findings",
    at: "findings",
  },
  {
    name: "finding is null",
    mode: "github",
    doc: doc({ findings: [null] }),
    rule: "findings",
    at: "findings[0]",
  },
  {
    name: "finding is a string",
    mode: "github",
    doc: doc({ findings: ["Guard the empty list"] }),
    rule: "findings",
    at: "findings[0]",
  },
  {
    name: "unknown top-level key",
    mode: "github",
    doc: doc({ summary: "Looks good." }),
    rule: "unknown_key",
    at: "summary",
  },
  {
    name: "unknown finding key",
    mode: "github",
    doc: docWith(finding(), finding({ body: "Extra." })),
    rule: "unknown_key",
    at: "findings[1].body",
  },

  // path, text
  {
    name: "path empty",
    mode: "github",
    doc: docWith(finding({ path: "" })),
    rule: "path",
    at: "findings[0].path",
  },
  {
    name: "text empty",
    mode: "github",
    doc: docWith(finding({ text: "" })),
    rule: "text",
    at: "findings[0].text",
  },

  // line
  {
    name: "line zero",
    mode: "github",
    doc: docWith(finding({ line: 0 })),
    rule: "line",
    at: "findings[0].line",
  },
  {
    name: "line negative",
    mode: "github",
    doc: docWith(finding({ line: -3 })),
    rule: "line",
    at: "findings[0].line",
  },
  {
    name: "line fractional",
    mode: "github",
    doc: docWith(finding({ line: 4.5 })),
    rule: "line",
    at: "findings[0].line",
  },
  {
    name: "line a string",
    mode: "github",
    doc: docWith(finding({ line: "42" })),
    rule: "line",
    at: "findings[0].line",
  },

  // start_line
  {
    name: "start_line without line",
    mode: "github",
    doc: docWith(bodyOnly(finding({ start_line: 40 }))),
    rule: "start_line",
    at: "findings[0].start_line",
  },
  {
    name: "start_line equal to line",
    mode: "github",
    doc: docWith(finding({ start_line: 42 })),
    rule: "start_line",
    at: "findings[0].start_line",
  },
  {
    name: "start_line after line",
    mode: "github",
    doc: docWith(finding({ start_line: 50 })),
    rule: "start_line",
    at: "findings[0].start_line",
  },

  // side
  {
    name: "side not RIGHT/LEFT",
    mode: "github",
    doc: docWith(finding({ side: "right" })),
    rule: "side",
    at: "findings[0].side",
  },
  {
    name: "side not RIGHT/LEFT on a body finding",
    mode: "github",
    doc: docWith(finding({ line: null, side: "right" })),
    rule: "side",
    at: "findings[0].side",
  },
  {
    name: "side null on a finding with a line",
    mode: "github",
    doc: docWith(finding(), finding({ side: null })),
    rule: "side",
    at: "findings[1].side",
  },
  {
    name: "side set on a body finding",
    mode: "github",
    doc: docWith(finding({ line: null, side: "RIGHT" })),
    rule: "side",
    at: "findings[0].side",
  },

  // severity
  {
    name: "severity outside the enum",
    mode: "github",
    doc: docWith(important({ severity: "Important" })),
    rule: "severity",
    at: "findings[0].severity",
  },

  // merge_blocker
  {
    name: "merge_blocker on a nit",
    mode: "github",
    doc: docWith(finding({ severity: "nit", merge_blocker: false })),
    rule: "merge_blocker",
    at: "findings[0].merge_blocker",
  },
  {
    name: "merge_blocker not a boolean",
    mode: "github",
    doc: docWith(important({ merge_blocker: "yes" })),
    rule: "merge_blocker",
    at: "findings[0].merge_blocker",
  },
  {
    name: "merge_blocker null on important",
    mode: "github",
    doc: docWith(important({ merge_blocker: null })),
    rule: "merge_blocker",
    at: "findings[0].merge_blocker",
  },

  // failure_scenario
  {
    name: "failure_scenario empty on important",
    mode: "github",
    doc: docWith(important({ failure_scenario: "" })),
    rule: "failure_scenario",
    at: "findings[0].failure_scenario",
  },
  {
    name: "failure_scenario null on important",
    mode: "github",
    doc: docWith(important({ failure_scenario: null })),
    rule: "failure_scenario",
    at: "findings[0].failure_scenario",
  },
  {
    name: "failure_scenario on a question",
    mode: "github",
    doc: docWith(finding({ failure_scenario: "A site with no wells raises." })),
    rule: "failure_scenario",
    at: "findings[0].failure_scenario",
  },

  // norm_id
  {
    name: "norm_id unknown",
    mode: "github",
    doc: docWith(finding({ norm_id: "elixir-999" })),
    rule: "norm_id",
    at: "findings[0].norm_id",
  },
  {
    name: "norm_id contested",
    mode: "github",
    doc: docWith(finding(), finding({ norm_id: "ecto-006" })),
    rule: "norm_id",
    at: "findings[1].norm_id",
  },
  {
    name: "norm_id retired",
    mode: "github",
    doc: docWith(finding({ norm_id: "ecto-001" })),
    rule: "norm_id",
    at: "findings[0].norm_id",
  },
  {
    name: "norm_id authoring-only",
    mode: "github",
    doc: docWith(finding({ norm_id: "testing-001" })),
    rule: "norm_id",
    at: "findings[0].norm_id",
  },

  // note
  {
    name: "note empty",
    mode: "github",
    doc: doc({ note: "" }),
    rule: "note",
    at: "note",
  },
  {
    name: "note over 25 words",
    mode: "github",
    doc: doc({ note: words(26) }),
    rule: "note",
    at: "note",
  },

  // earlier_resolved
  {
    name: "earlier_resolved not a boolean",
    mode: "github",
    doc: doc({ earlier_resolved: "yes" }),
    rule: "earlier_resolved",
    at: "earlier_resolved",
  },

  // comment_cap
  {
    name: "an important and 8 questions in github mode",
    mode: "github",
    doc: docWith(important(), ...questions(8)),
    rule: "comment_cap",
    at: "findings",
  },
  {
    name: "an important and 8 questions in local mode",
    mode: "local",
    doc: docWith(important(), ...questions(8)),
    rule: "comment_cap",
    at: "findings",
  },
  {
    name: "an important body finding and 9 questions in github mode",
    mode: "github",
    doc: docWith(bodyOnly(important()), ...questions(9)),
    rule: "comment_cap",
    at: "findings",
  },

  // nit_cap
  {
    name: "3 nits in local mode",
    mode: "local",
    doc: docWith(...nits(3)),
    rule: "nit_cap",
    at: "findings",
  },
  {
    name: "3 body nits in github mode",
    mode: "github",
    doc: docWith(...nits(3).map(bodyOnly)),
    rule: "nit_cap",
    at: "findings",
  },
];

// The local-only fields; each generates the same four cases
for (const key of ["let_go", "verdict"]) {
  cases.push(
    {
      name: `${key} in github mode`,
      mode: "github",
      doc: doc({ [key]: "Let the naming go." }),
      rule: key,
      at: key,
    },
    {
      name: `${key} in candidates mode`,
      mode: "candidates",
      doc: doc({ [key]: "Let the naming go." }),
      rule: key,
      at: key,
    },
    {
      name: `${key} not a string in local mode`,
      mode: "local",
      doc: doc({ [key]: 3 }),
      rule: key,
      at: key,
    },
    {
      name: `${key} empty in local mode`,
      mode: "local",
      doc: doc({ [key]: "" }),
      rule: key,
      at: key,
    },
  );
}

/*
 * The strict schema's keys, taken from the builders, which set every key;
 * each generates one "key missing" case
 */
const TOP_LEVEL_KEYS = Object.keys(doc());
const FINDING_KEYS = Object.keys(finding());

for (const key of TOP_LEVEL_KEYS) {
  cases.push({
    name: `${key} missing`,
    mode: "github",
    doc: without(doc(), key),
    rule: key,
    at: key,
  });
}

for (const key of FINDING_KEYS) {
  cases.push({
    name: `${key} missing`,
    mode: "github",
    // A body finding, where side may be null: only the missing key is wrong
    doc:
      key === "side"
        ? docWith(without(bodyOnly(finding()), key))
        : docWith(without(finding(), key)),
    rule: key,
    at: `findings[0].${key}`,
  });
}

describe("runChecks reports each broken rule at its location", () => {
  for (const { name, mode, doc: d, rule, at } of cases) {
    test(`${name} -> ${rule} at ${JSON.stringify(at)}`, () => {
      const got = brokenRules(runChecks(d, { mode, norms: NORMS }));
      assert.deepEqual(
        got,
        [{ rule, at }],
        `expected only ${JSON.stringify({ rule, at })}, ` +
          `got ${JSON.stringify(got)}`,
      );
    });
  }
});

describe("runChecks accepts valid documents", () => {
  function full() {
    return doc({
      note: "Two real problems; the rest is polish.",
      earlier_resolved: true,
      let_go: null,
      findings: [
        important({ start_line: 40, side: "RIGHT", norm_id: "elixir-001" }),
        important({
          path: "lib/app/wells.ex",
          merge_blocker: false,
          side: "LEFT",
        }),
        nit({ text: "Rename `x` to `well_count`." }),
        nit({
          path: "lib/app/wells.ex",
          line: 7,
          text: "Drop the comment.",
        }),
        bodyOnly(finding()),
      ],
    });
  }

  test("a full github file", () => {
    assert.deepEqual(runChecks(full(), { mode: "github", norms: NORMS }), []);
  });

  test("a full local file with let_go and verdict", () => {
    assert.deepEqual(
      runChecks(
        {
          ...full(),
          let_go: "The naming nits were left out; they are taste.",
          verdict: "One real problem in the chart query; the rest is polish.",
        },
        { mode: "local", norms: NORMS },
      ),
      [],
    );
  });

  test("a finding citing a review-only norm", () => {
    assert.deepEqual(
      runChecks(docWith(finding({ norm_id: "process-001" })), {
        mode: "github",
        norms: NORMS,
      }),
      [],
    );
  });

  test("a candidates file over both caps", () => {
    const d = docWith(important(), ...questions(6), ...nits(4));
    assert.deepEqual(runChecks(d, { mode: "candidates", norms: NORMS }), []);
  });

  test("a note of exactly 25 words", () => {
    assert.deepEqual(
      runChecks(doc({ note: words(25) }), { mode: "github", norms: NORMS }),
      [],
    );
  });

  test("earlier_resolved: false", () => {
    assert.deepEqual(
      runChecks(doc({ earlier_resolved: false }), {
        mode: "github",
        norms: NORMS,
      }),
      [],
    );
  });

  test("exactly 8 inline findings, in github and local", () => {
    const d = docWith(important(), ...questions(7));
    assert.deepEqual(runChecks(d, { mode: "github", norms: NORMS }), []);
    assert.deepEqual(runChecks(d, { mode: "local", norms: NORMS }), []);
  });

  test("8 inline findings and a body finding, in github and local", () => {
    const d = docWith(important(), ...questions(7), bodyOnly(finding()));
    assert.deepEqual(runChecks(d, { mode: "github", norms: NORMS }), []);
    assert.deepEqual(runChecks(d, { mode: "local", norms: NORMS }), []);
  });

  test("9 questions and no important finding, in github and local", () => {
    // With no important finding, every finding goes in the review body
    const d = docWith(...questions(9));
    assert.deepEqual(runChecks(d, { mode: "github", norms: NORMS }), []);
    assert.deepEqual(runChecks(d, { mode: "local", norms: NORMS }), []);
  });

  test("exactly 2 nits, in github and local", () => {
    const d = docWith(...nits(2));
    assert.deepEqual(runChecks(d, { mode: "github", norms: NORMS }), []);
    assert.deepEqual(runChecks(d, { mode: "local", norms: NORMS }), []);
  });

  test("an empty findings array, in every mode", () => {
    for (const mode of ["github", "local", "candidates"]) {
      assert.deepEqual(
        runChecks(doc({ findings: [] }), { mode, norms: NORMS }),
        [],
      );
    }
  });
});

describe("runChecks lists every problem once", () => {
  test("comment_cap reports once however far over the cap", () => {
    const broken = runChecks(docWith(important(), ...questions(12)), {
      mode: "github",
      norms: NORMS,
    });
    assert.deepEqual(brokenRulesFor(broken, "comment_cap"), [
      { rule: "comment_cap", at: "findings" },
    ]);
  });

  test("nit_cap reports once however far over the cap", () => {
    const broken = runChecks(docWith(...nits(5)), {
      mode: "github",
      norms: NORMS,
    });
    assert.deepEqual(brokenRulesFor(broken, "nit_cap"), [
      { rule: "nit_cap", at: "findings" },
    ]);
  });

  test("results come in document order", () => {
    const d = doc({
      note: words(26),
      let_go: "Let the naming go.",
      zz: "Extra.",
      findings: [finding({ start_line: 50, text: "" })],
    });
    assert.deepEqual(
      brokenRules(runChecks(d, { mode: "github", norms: NORMS })),
      [
        { rule: "note", at: "note" },
        { rule: "let_go", at: "let_go" },
        { rule: "unknown_key", at: "zz" },
        { rule: "start_line", at: "findings[0].start_line" },
        { rule: "text", at: "findings[0].text" },
      ],
    );
  });

  test("an incorrectly typed start_line on a body finding reports it once", () => {
    const broken = runChecks(docWith(bodyOnly(finding({ start_line: "40" }))), {
      mode: "github",
      norms: NORMS,
    });
    assert.deepEqual(brokenRulesFor(broken, "start_line"), [
      { rule: "start_line", at: "findings[0].start_line" },
    ]);
  });

  test("the side message names the valid sides", () => {
    const broken = runChecks(docWith(finding({ side: "right" })), {
      mode: "github",
      norms: NORMS,
    });
    const [side] = broken.filter(({ rule }) => rule === "side");
    assert.ok(
      side.message.includes("one of RIGHT, LEFT"),
      `expected the valid sides in ${JSON.stringify(side.message)}`,
    );
  });
});

describe("parseNorms reads each norm's status and applies", () => {
  const TOPIC_MD = `---
topic: elixir
globs: [lib/**/*.ex]
---
# Norms: elixir

Format: \`.claude/skills/learn-from-reviews/references/norm-format.md\`.

### elixir-001 — Fail fast on misconfiguration and invariant violations
- status: active · confidence: established · applies: review+authoring · scope: lib/**/*.ex
- rule: Crash on invariant violations.

### elixir-002 — Bind query results to a real domain name
- status: active · confidence: emerging · applies: authoring · scope: test/**

### elixir-003 — Markdown bullet character in docs
- status: contested · applies: review · scope: lib/**/*.ex

### elixir-004 — Use \`Repo.transact/2\`
- status: retired · confidence: established · applies: authoring · scope: lib/**/*.ex

### elixir-005 — A heading without a status line
- rule: Never cited.

## Facts (source: review threads)

### Units
- status: active · confidence: established · applies: review · scope: lib/**
`;

  test("maps each norm ID to its status and applies, as written", () => {
    const { norms, malformed } = parseNorms(TOPIC_MD);
    assert.deepEqual(
      norms,
      new Map([
        ["elixir-001", { status: "active", applies: "review+authoring" }],
        ["elixir-002", { status: "active", applies: "authoring" }],
        ["elixir-003", { status: "contested", applies: "review" }],
        ["elixir-004", { status: "retired", applies: "authoring" }],
      ]),
    );
    assert.deepEqual(malformed, ["elixir-005"]);
  });

  test("lists a last-line heading with no newline as malformed", () => {
    const { norms, malformed } = parseNorms(
      "# Norms: elixir\n\n" +
        "### elixir-001 — Fail fast on invariant violations\n" +
        "- status: active · applies: review · scope: lib/**/*.ex\n\n" +
        "### elixir-099 — Last line",
    );
    assert.deepEqual(malformed, ["elixir-099"]);
    assert.equal(norms.has("elixir-099"), false);
  });
});

describe("readNorms merges every topic file in a directory", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "read-norms-"));
  after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  test("lists a malformed entry with its file's name and ID", () => {
    const dir = path.join(tmp, "with-malformed");
    writeTopic(
      dir,
      "accounts",
      "# Norms: accounts\n\n" +
        "### accounts-001 — Scope every query to the site\n" +
        "- status: active · applies: review · scope: lib/**/*.ex\n",
    );
    writeTopic(
      dir,
      "ecto",
      "# Norms: ecto\n\n" +
        "### ecto-001 — Preload in the context\n" +
        "- status: active · applies: review · scope: lib/**/*.ex\n\n" +
        "### ecto-012 - Hyphen instead of the em dash\n" +
        "- status: active · applies: review · scope: lib/**/*.ex\n",
    );
    const { norms, malformed } = readNorms(dir);
    assert.deepEqual(malformed, [{ file: "ecto.md", id: "ecto-012" }]);
    assert.deepEqual([...norms.keys()].toSorted(), [
      "accounts-001",
      "ecto-001",
    ]);
  });

  test("the real norms have no malformed entries", () => {
    const { norms, malformed } = readNorms(NORMS_DIR);
    assert.deepEqual(malformed, []);
    assert.ok(norms.size > 0, `expected norms in ${NORMS_DIR}`);
  });
});

describe("the CLI's exit codes and output", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "check-findings-"));
  after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  function writeTmp(name, content) {
    const file = path.join(tmp, name);
    fs.writeFileSync(file, content);

    return file;
  }

  function run(...args) {
    return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });
  }

  // Runs a copy of the script inside a fake repo under <root>, next to copies
  // of the scripts' production modules (i.e., every *.mjs file excluding the
  // tests and fixtures), which it may import. The CLI finds the norms relative
  // to its own file, so the copy reads <root>/.claude/review-knowledge/norms/,
  // which each test controls.
  function runCopy(root, ...args) {
    const dir = path.join(root, ".claude/skills/team-pr-review/scripts");
    fs.mkdirSync(dir, { recursive: true });
    // Use the real path, so the copy runs even if check_findings.mjs's
    // entry-point check stops resolving symlinks.
    const realDir = fs.realpathSync(dir);
    const modules = fs
      .readdirSync(import.meta.dirname)
      .filter(
        (name) =>
          name.endsWith(".mjs") &&
          !name.endsWith(".test.mjs") &&
          !name.endsWith(".fixture.mjs"),
      );
    for (const name of modules) {
      fs.copyFileSync(
        path.join(import.meta.dirname, name),
        path.join(realDir, name),
      );
    }
    const script = path.join(realDir, "check_findings.mjs");

    return spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
  }

  // The norms folder that runCopy(root, ...) reads
  function normsDirIn(root) {
    return path.join(root, ".claude/review-knowledge/norms");
  }

  function runWithoutNorms() {
    return runCopy(path.join(tmp, "no-norms"), "--mode", "github", validFile);
  }

  // A topic file with no norm headings, so no norms (and none malformed).
  const normlessTopic = "# Norms: elixir\n\nNo norms yet.\n";

  function runWithEmptyNorms() {
    const root = path.join(tmp, "empty-norms");
    writeTopic(normsDirIn(root), "elixir", normlessTopic);

    return runCopy(root, "--mode", "github", validFile);
  }

  function appliesToReview(norm) {
    return norm.applies.split("+").includes("review");
  }

  function isCitable(norm) {
    return norm.status === "active" && appliesToReview(norm);
  }

  function isInactive(norm) {
    return norm.status !== "active" && appliesToReview(norm);
  }

  function findNormId(norms, predicate) {
    return [...norms].find(([, norm]) => predicate(norm))?.[0];
  }

  function citingFile(name, normId) {
    const content = JSON.stringify(docWith(finding({ norm_id: normId })));

    return writeTmp(name, content);
  }

  // Asserts the --json output's mode and its findings' rule and at, in order,
  // and that every finding carries a message.
  function assertJsonFindings(stdout, mode, expected) {
    const parsed = JSON.parse(stdout);
    assert.equal(parsed.mode, mode);
    assert.deepEqual(brokenRules(parsed.findings), expected);
    for (const f of parsed.findings) {
      assert.equal(typeof f.message, "string");
      assert.ok(f.message.length > 0);
    }
  }

  const validFile = writeTmp(
    "valid.json",
    JSON.stringify(docWith(important(), finding({ severity: "nit" }))),
  );
  const brokenFile = writeTmp(
    "broken.json",
    JSON.stringify(doc({ let_go: "Let the naming go." })),
  );
  // Breaks exactly nit_cap and let_go in github mode.
  const twoRulesFile = writeTmp(
    "two-rules.json",
    JSON.stringify(doc({ findings: nits(3), let_go: "Let the naming go." })),
  );
  // The real norms, which the CLI reads: one citable, and one that applies to
  // review but isn't active (i.e., only its status makes it uncitable)
  const realNorms = readNorms(NORMS_DIR).norms;
  const citableId = findNormId(realNorms, isCitable);
  const inactiveId = findNormId(realNorms, isInactive);
  // File-derived strings that would start new log lines if printed raw.
  const injectionFile = writeTmp(
    "injection.json",
    JSON.stringify(
      docWith(
        finding({
          "evil\n::notice::injected": "Extra.",
          norm_id: "x\n::error::forged",
        }),
      ),
    ),
  );
  // Node's JSON.parse error quotes the raw text, newline included.
  const badJsonInjectionFile = writeTmp(
    "bad-injection.json",
    '{"findings":[1,\n::error::forged everything}',
  );

  test("valid file exits 0 with --json", () => {
    const result = run("--mode", "github", "--json", validFile);
    assert.equal(result.status, 0);
    assert.deepEqual(JSON.parse(result.stdout), {
      mode: "github",
      findings: [],
    });
  });

  test("broken rules exit 1 and plain output names every broken rule", () => {
    const result = run("--mode", "github", twoRulesFile);
    assert.equal(result.status, 1);
    assert.ok(
      result.stdout.includes("nit_cap"),
      `expected "nit_cap" in stdout, got ${JSON.stringify(result.stdout)}`,
    );
    assert.ok(
      result.stdout.includes("let_go"),
      `expected "let_go" in stdout, got ${JSON.stringify(result.stdout)}`,
    );
  });

  test("a non-object document shows (document) as its location", () => {
    const result = run("--mode", "github", writeTmp("null.json", "null"));
    assert.equal(result.status, 1);
    assert.ok(
      result.stdout.includes("(document)"),
      `expected "(document)" in stdout, got ${JSON.stringify(result.stdout)}`,
    );
  });

  test("--json prints the broken rules as JSON and exits 1", () => {
    const result = run("--mode", "github", "--json", brokenFile);
    assert.equal(result.status, 1);
    assertJsonFindings(result.stdout, "github", [
      { rule: "let_go", at: "let_go" },
    ]);
  });

  test("the mode decides the result: let_go passes in local mode", () => {
    assert.equal(run("--mode", "local", brokenFile).status, 0);
  });

  test(
    "a norm_id citable in the real norms exits 0",
    {
      skip: citableId === undefined ? `no citable norm in ${NORMS_DIR}` : false,
    },
    () => {
      const file = citingFile("citable-norm.json", citableId);
      assert.equal(run("--mode", "github", file).status, 0);
    },
  );

  test(
    "a norm_id inactive in the real norms exits 1 with norm_id in --json",
    {
      skip:
        inactiveId === undefined
          ? `no contested or retired review norm in ${NORMS_DIR}`
          : false,
    },
    () => {
      const file = citingFile("inactive-norm.json", inactiveId);
      const result = run("--mode", "github", "--json", file);
      assert.equal(result.status, 1);
      assertJsonFindings(result.stdout, "github", [
        { rule: "norm_id", at: "findings[0].norm_id" },
      ]);
    },
  );

  test("missing file argument exits 2", () => {
    assert.equal(run("--mode", "github").status, 2);
  });

  test("an empty file argument exits 2 as a missing file", () => {
    const empty = run("--mode", "github", "");
    assert.equal(empty.status, 2);
    assert.equal(empty.stderr, run("--mode", "github").stderr);
  });

  test("a second file argument exits 2", () => {
    assert.equal(run("--mode", "github", validFile, validFile).status, 2);
  });

  test("unreadable file exits 2", () => {
    assert.equal(
      run("--mode", "github", path.join(tmp, "does-not-exist.json")).status,
      2,
    );
  });

  test("unknown mode exits 2", () => {
    assert.equal(run("--mode", "review", validFile).status, 2);
  });

  test("missing mode exits 2", () => {
    assert.equal(run(validFile).status, 2);
  });

  test("a copy of the script reads its own norms and exits 0", () => {
    // Only the temp norms define fixture-001, so passing proves the copy read them
    const root = path.join(tmp, "with-norms");
    writeTopic(
      normsDirIn(root),
      "fixture",
      "# Norms: fixture\n\n" +
        "### fixture-001 — Fail fast on invariant violations\n" +
        "- status: active · confidence: established · " +
        "applies: review+authoring · scope: lib/**/*.ex\n",
    );
    const file = citingFile("fixture-norm.json", "fixture-001");
    assert.equal(runCopy(root, "--mode", "github", file).status, 0);
  });

  test("a missing norms directory exits 2", () => {
    assert.equal(runWithoutNorms().status, 2);
  });

  test("a norms directory with no norms exits 2", () => {
    assert.equal(runWithEmptyNorms().status, 2);
  });

  test("a missing and an empty norms directory report different errors", () => {
    // One root for both runs, so the root's path cannot tell them apart.
    const root = path.join(tmp, "same-root");
    const missing = runCopy(root, "--mode", "github", validFile);
    writeTopic(normsDirIn(root), "elixir", normlessTopic);
    const empty = runCopy(root, "--mode", "github", validFile);
    assert.equal(missing.status, 2);
    assert.equal(empty.status, 2);
    assert.ok(
      missing.stderr.length > 0,
      "expected an error for a missing norms directory",
    );
    assert.ok(
      empty.stderr.length > 0,
      "expected an error for an empty norms directory",
    );
    assert.notEqual(missing.stderr, empty.stderr);
  });

  test("a norms directory with a malformed norm entry exits 2", () => {
    const root = path.join(tmp, "malformed-norms");
    writeTopic(
      normsDirIn(root),
      "fixture",
      "# Norms: fixture\n\n" +
        "### fixture-001 — Fail fast on invariant violations\n" +
        "- status: active · applies: review · scope: lib/**/*.ex\n\n" +
        "### fixture-002 - A hyphen instead of the em dash\n" +
        "- status: active · applies: review · scope: lib/**/*.ex\n\n" +
        "### fixture-003 — A blank line before the status line\n\n" +
        "- status: active · applies: review · scope: lib/**/*.ex\n",
    );
    const file = citingFile("malformed-norms.json", "fixture-001");
    const result = runCopy(root, "--mode", "github", file);
    assert.equal(result.status, 2);
    for (const id of ["fixture-002", "fixture-003"]) {
      assert.ok(
        result.stderr.includes(id),
        `expected "${id}" in stderr, got ${JSON.stringify(result.stderr)}`,
      );
    }
    assert.equal(
      result.stderr.includes("fixture-001"),
      false,
      `expected no "fixture-001", got ${JSON.stringify(result.stderr)}`,
    );
  });

  test("invalid JSON cannot start a new line of stderr", () => {
    const result = run("--mode", "github", badJsonInjectionFile);
    assert.equal(result.status, 2);
    const forged = result.stderr
      .split(/\r\n|\r|\n/)
      .filter((line) => line.startsWith("::"));
    assert.deepEqual(forged, []);
  });

  test("file-derived strings cannot start a new line of plain output", () => {
    const result = run("--mode", "github", injectionFile);
    assert.equal(result.status, 1);
    const forged = result.stdout
      .split(/\r\n|\r|\n/)
      .filter((line) => line.startsWith("::"));
    assert.deepEqual(forged, []);
  });
});
