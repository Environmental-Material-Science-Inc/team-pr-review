/**
 * Builders for valid findings documents, shared by the team-pr-review test
 * suites.
 */

export const SCENARIO = "A site with no wells raises in the chart query.";
export const QUESTION = "Is the site always preloaded here?";
export const GUARD = "Guard the empty well list before building the query.";

/* Builders: each case differs from a valid doc in exactly one way */
export function finding(overrides = {}) {
  return {
    path: "lib/app/sites.ex",
    line: 42,
    start_line: null,
    side: "RIGHT",
    severity: "question",
    merge_blocker: null,
    failure_scenario: null,
    text: QUESTION,
    norm_id: null,
    ...overrides,
  };
}

export function important(overrides = {}) {
  return finding({
    severity: "important",
    merge_blocker: true,
    failure_scenario: SCENARIO,
    text: GUARD,
    ...overrides,
  });
}

export function doc(overrides = {}) {
  return {
    note: null,
    earlier_resolved: null,
    let_go: null,
    verdict: null,
    findings: [finding()],
    ...overrides,
  };
}

export function docWith(...findings) {
  return doc({ findings });
}

export function nit(overrides = {}) {
  return finding({ severity: "nit", text: "Rename this.", ...overrides });
}

// A finding for the review body (i.e., not anchored to a line)
export function bodyOnly(f) {
  return { ...f, line: null, side: null };
}
