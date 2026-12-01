/**
 * Review-format rules shared by check_findings.mjs (the findings-file
 * validator) and render_review.mjs (the findings-file renderer).
 */
import { isImportant } from "./findings.mjs";

/**
 * Splits a review's findings into those placed inline and those placed in the
 * review body.
 *
 * Findings with a line are only placed inline when at least one finding in
 * the review is important; otherwise, every finding goes in the review body.
 *
 * @returns {{ inline: object[], body: object[] }} both in document order
 */
export function placeFindings(findings) {
  const hasImportant = findings.some(isImportant);
  if (!hasImportant) {
    return { inline: [], body: findings };
  }

  return {
    inline: findings.filter((finding) => finding.line !== null),
    body: findings.filter((finding) => finding.line === null),
  };
}
