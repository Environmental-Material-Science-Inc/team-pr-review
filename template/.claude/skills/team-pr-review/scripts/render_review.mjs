/**
 * Findings-file renderer for the team-pr-review skill.
 *
 * Turns a findings file that check_findings.mjs has accepted into one of two
 * targets:
 *   renderGithub    the review to post (i.e., review.json: commit_id, event,
 *                   body and inline comments)
 *   renderMarkdown  a local report, in sections
 *
 * It adds the severity markers, the "Do not merge:" prefix, the (norm X)
 * citations, the clean verdict and the re-review opener. Placement (inline or
 * in the body) comes from placeFindings in review_format.mjs.
 *
 * The input is trusted: it is not validated again here.
 */
import { SEVERITIES, Severity, Side, isImportant } from "./findings.mjs";
import { placeFindings } from "./review_format.mjs";

// Questions are unmarked
const MARKERS = Object.freeze({
  [Severity.IMPORTANT]: "🔴",
  [Severity.NIT]: "🟡",
  [Severity.QUESTION]: null,
});

const CLEAN = "No findings.";
const RE_REVIEW = "Re-review:";
const CLEAN_RE_REVIEW = `${RE_REVIEW} no new findings.`;
const EARLIER_RESOLVED = "Earlier finding resolved.";

/* Findings */
// Sorts findings by severity, most severe first; stable within each severity
function bySeverity(findings) {
  return findings.toSorted(
    (a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity),
  );
}

function markerPrefix(finding) {
  const marker = MARKERS[finding.severity];

  return marker === null ? "" : `${marker} `;
}

// The finding's claim, without its marker. A multi-line text (e.g., one ending
// in a fenced code block) takes its citation as a paragraph of its own, so that
// the citation cannot break the text's last line.
function claim(finding) {
  const doNotMerge = finding.merge_blocker === true ? "Do not merge: " : "";

  let norm = "";
  if (finding.norm_id !== null) {
    const separator = finding.text.includes("\n") ? "\n\n" : " ";
    norm = `${separator}(norm ${finding.norm_id})`;
  }

  return `${doNotMerge}${finding.text}${norm}`;
}

// The finding's reference in a body list, e.g. `path:start-end` (deleted line)
function location(finding) {
  const { path, line, start_line: startLine, side } = finding;

  let lines = "";
  if (line !== null) {
    lines = startLine !== null ? `:${startLine}-${line}` : `:${line}`;
  }
  const deleted = side === Side.LEFT ? " (deleted line)" : "";

  return `\`${path}${lines}\`${deleted}`;
}

// The findings as a markdown list, one item per finding, in severity order.
// An important finding's failure scenario follows its claim, set off by blank
// lines. Every line of an item after its first line is indented 2 spaces (blank
// lines stay empty), so a multi-line claim or scenario remains aligned with its
// item.
function bodyList(findings) {
  const lines = [];

  for (const finding of bySeverity(findings)) {
    const [first, ...rest] = claim(finding).split("\n");
    if (isImportant(finding)) {
      rest.push("", ...finding.failure_scenario.split("\n"), "");
    }
    lines.push(
      `- ${markerPrefix(finding)}${location(finding)} - ${first}`,
      ...rest.map((line) => (line.trim() === "" ? "" : `  ${line}`)),
    );
  }

  if (lines.at(-1) === "") {
    lines.pop();
  }

  return lines.join("\n");
}

/* Verdicts */
function cleanVerdict(note) {
  return note !== null ? `${CLEAN} ${note}` : CLEAN;
}

function withEarlierResolved(text, earlierResolved) {
  return earlierResolved === true ? `${text} ${EARLIER_RESOLVED}` : text;
}

/* GitHub */
function inlineComment(finding) {
  const { path, line, start_line: startLine, side } = finding;
  const range =
    startLine !== null ? { start_line: startLine, start_side: side } : {};

  let body = `${markerPrefix(finding)}${claim(finding)}`;
  if (isImportant(finding)) {
    body += `\n\n${finding.failure_scenario}`;
  }

  return { path, line, side, ...range, body };
}

function githubBody(doc, body, isReReview) {
  if (doc.findings.length === 0) {
    return isReReview
      ? withEarlierResolved(CLEAN_RE_REVIEW, doc.earlier_resolved)
      : cleanVerdict(doc.note);
  }

  const paragraphs = [];
  if (isReReview) {
    paragraphs.push(withEarlierResolved(RE_REVIEW, doc.earlier_resolved));
  }
  if (doc.note !== null) {
    paragraphs.push(doc.note);
  }
  if (body.length > 0) {
    paragraphs.push(bodyList(body));
  }

  return paragraphs.join("\n\n");
}

/**
 * Renders a findings file as the GitHub review to post.
 *
 * Only a non-null lastReviewedSha makes the review a re-review.
 *
 * @returns {{ commit_id: string, event: "COMMENT", body: string,
 *   comments: object[] }}
 */
export function renderGithub(doc, { commitId, lastReviewedSha }) {
  const { inline, body } = placeFindings(doc.findings);
  const isReReview = lastReviewedSha !== null;

  return {
    commit_id: commitId,
    event: "COMMENT",
    body: githubBody(doc, body, isReReview),
    comments: bySeverity(inline).map(inlineComment),
  };
}

/* Markdown */
// The verdict, or null when there is none to show
function markdownVerdict(doc) {
  if (doc.verdict !== null) {
    return doc.verdict;
  }

  return doc.findings.length === 0 ? cleanVerdict(doc.note) : doc.note;
}

/**
 * Renders a findings file as a local markdown report: its Verdict, Findings,
 * and "What I checked and let go" sections, in order. An empty section is
 * omitted.
 *
 * @returns {string}
 */
export function renderMarkdown(doc) {
  const sections = [
    ["Verdict", markdownVerdict(doc)],
    ["Findings", doc.findings.length > 0 ? bodyList(doc.findings) : null],
    ["What I checked and let go", doc.let_go],
  ];

  const rendered = sections
    .filter(([, content]) => content !== null)
    .map(([heading, content]) => `## ${heading}\n\n${content}`);

  return `${rendered.join("\n\n")}\n`;
}
