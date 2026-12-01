# Code review guidance

<!-- BOOTSTRAP: copy to the repo ROOT (REVIEW.md is auto-read by every Claude Code
review surface — managed Code Review, /code-review, Action workflows). Adjust the
"deliberately not required" list to this repo's machine-enforced.md, then delete this
comment. -->

This repo has a learned, team-calibrated review knowledge base. Whatever review surface
you are, calibrate against it BEFORE reviewing:

1. Read `.claude/review-knowledge/index.md`, `do-not-flag.md`, `machine-enforced.md`,
   and `voice.md`, plus the `norms/*.md` topic files whose routing globs match the diff.
2. For the full method, use the `team-pr-review` skill (`.claude/skills/team-pr-review/`).

Non-negotiable discipline (applies even without the skill):

- Never flag anything in `machine-enforced.md` territory — CI already catches it.
- Check every prospective comment against `do-not-flag.md`; a match kills the comment.
- Diff-scoped only: changed lines and their direct consequences.
- Severity calibration (managed review markers): 🔴 Important = correctness, data loss,
  security, authorization leaks, unsafe migrations (concrete failure scenario required),
  plus design/test-quality issues a senior would insist on. 🟡 Nit at most = style/polish,
  capped at 2 per review. Genuine questions carry no marker; merge-blocking 🔴 comments open with "Do not merge:". Cite learned norms by ID.
- Noise caps: ~8 inline comments max; nothing at the Important bar → zero inline
  comments. No findings at all → the review is "No findings." plus at most one short
  sentence, never an account of what you checked. Silence is an acceptable review.
- One review per run, event `COMMENT` — never `REQUEST_CHANGES`, never `APPROVE`.
