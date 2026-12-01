/**
 * The findings-file schema for the team-pr-review skill: the field types and
 * tables shared by check_findings.mjs (the validator), review_format.mjs (the
 * placement rule) and render_review.mjs (the renderer).
 *
 * Every key is always present, and null means "none" or "doesn't apply".
 */

/**
 * @typedef {object} Type
 * @property {(value: unknown) => boolean} test
 * @property {string} expected what a valid value is, e.g. "a non-empty string"
 *
 * @typedef {object} Condition
 * @property {(object, options) => boolean} test whether the field applies
 * @property {string} text completes "when ..."
 * @property {(object) => boolean} [knownWhen] whether test can be decided;
 *   when it returns false, the field is skipped
 *
 * @typedef {object} Field
 * @property {Type} type
 * @property {boolean} nullable whether null is allowed where the field applies
 * @property {Condition} [appliesWhen] absent means the field always applies
 */

/* Field types */
export function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isNonEmptyString(value) {
  return typeof value === "string" && value.trim() !== "";
}

function isBoolean(value) {
  return typeof value === "boolean";
}

export function isPositiveInteger(value) {
  return Number.isInteger(value) && value > 0;
}

/** @returns {Type} */
function oneOf(values) {
  return {
    test: (value) => values.includes(value),
    expected: `one of ${values.join(", ")}`,
  };
}

/** @type {Type} */
const NON_EMPTY_STRING = {
  test: isNonEmptyString,
  expected: "a non-empty string",
};
/** @type {Type} */
const BOOLEAN = { test: isBoolean, expected: "a boolean" };
/** @type {Type} */
const LINE_NUMBER = { test: isPositiveInteger, expected: "a positive integer" };
/** @type {Type} */
const ARRAY = { test: Array.isArray, expected: "an array" };
export const Side = Object.freeze({ RIGHT: "RIGHT", LEFT: "LEFT" });
export const SIDE = oneOf(Object.values(Side));
// In rank order, most severe first
export const Severity = Object.freeze({
  IMPORTANT: "important",
  NIT: "nit",
  QUESTION: "question",
});
export const SEVERITIES = Object.values(Severity);
const SEVERITY = oneOf(SEVERITIES);

/* When a field applies */
function inLocalMode(_doc, { mode }) {
  return mode === "local";
}

export function isImportant(finding) {
  return finding.severity === Severity.IMPORTANT;
}

function hasValidSeverity(finding) {
  return SEVERITY.test(finding.severity);
}

/** @type {Condition} */
const LOCAL_ONLY = { test: inLocalMode, text: "the mode is local" };
// With an invalid severity, it is unknown whether the field applies; skip it
/** @type {Condition} */
const IMPORTANT_ONLY = {
  test: isImportant,
  text: "severity is important",
  knownWhen: hasValidSeverity,
};

/*
 * The field tables; specifies each key's type, whether null is allowed when the
 * field applies, and when it applies (a field that doesn't apply must be null).
 */
/** @type {Record<string, Field>} */
export const TOP_LEVEL_FIELDS = {
  note: { type: NON_EMPTY_STRING, nullable: true },
  earlier_resolved: { type: BOOLEAN, nullable: true },
  let_go: { type: NON_EMPTY_STRING, nullable: true, appliesWhen: LOCAL_ONLY },
  verdict: { type: NON_EMPTY_STRING, nullable: true, appliesWhen: LOCAL_ONLY },
  findings: { type: ARRAY, nullable: false },
};

/** @type {Record<string, Field>} */
export const FINDING_FIELDS = {
  path: { type: NON_EMPTY_STRING, nullable: false },
  line: { type: LINE_NUMBER, nullable: true },
  start_line: { type: LINE_NUMBER, nullable: true },
  side: { type: SIDE, nullable: true },
  severity: { type: SEVERITY, nullable: false },
  merge_blocker: {
    type: BOOLEAN,
    nullable: false,
    appliesWhen: IMPORTANT_ONLY,
  },
  failure_scenario: {
    type: NON_EMPTY_STRING,
    nullable: false,
    appliesWhen: IMPORTANT_ONLY,
  },
  text: { type: NON_EMPTY_STRING, nullable: false },
  norm_id: { type: NON_EMPTY_STRING, nullable: true },
};
