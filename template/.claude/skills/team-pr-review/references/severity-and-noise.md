# Severity and noise discipline

One severity vocabulary everywhere — the same one the managed Claude Code Review emits:

- **🔴 Important** — worth acting on before merge. Two classes:
  - *Merge-blockers*: correctness, data loss/corruption, security, tenancy/authorization
    leak, unsafe migration. State the concrete failure scenario (inputs/state → wrong
    outcome) and OPEN the comment with "Do not merge:" — if you can't articulate the
    scenario, it isn't a merge-blocker.
  - *Senior-would-insist*: design, query, or test-quality issues this team demonstrably
    insists on — wrong layer/boundary, query work that belongs in the database, a test
    asserting the wrong thing. Backed by a learned norm or a clearly articulable
    engineering reason.
- **🟡 Nit** — minor polish worth a one-liner. **Max 2 per review**; pick the two that
  matter most and silently drop the rest.
- **Questions carry no marker.** A genuine question (real uncertainty about intent or a
  design alternative worth weighing) is written as a question, the way this team writes
  them — not a criticism with a question mark, and not something the PR body already
  answers.
- **Pre-existing issues are not posted at all** (dnf-u2) — only changed lines and their
  direct consequences.

## Noise discipline

- **Hard cap: ~8 inline comments.** Over budget → keep by severity, drop from the bottom.
- **No 🔴 findings → no inline comments at all.** Do not manufacture nits to look
  thorough. A nit or question that still deserves saying goes in the review body, one
  sentence each with its `file:line`.
- **One comment per root cause.** The same mistake in five places is one comment naming
  the pattern ("applies to the other call sites in this file too"), not five comments.
- **No hedged speculation.** "Might", "could potentially", "consider whether" without a
  concrete scenario are the house style of noisy bots. Either you can say what goes
  wrong, or you say nothing.
- **Tests: ask for the missing assertion, not for coverage.** Requesting one specific,
  discriminating test for new logic (backed by a testing norm) is legitimate; "this PR
  needs more tests" or coverage-percentage demands are not — coverage is deliberately
  un-gated in repos that chose that.
- **Never review your own review.** No summary tables of the diff, no restating what the
  PR does back at the author, no emoji taxonomies beyond the two markers, no effort
  estimates.
- **Resolved is resolved.** If a thread already discussed and settled a point (by anyone,
  including another bot being dismissed), do not reopen it.

## The clean verdict

When a posted review has no findings, its whole body is:

> No findings.

Optionally followed by ONE sentence of at most ~25 words, and only if it tells the author
something they can use — a risk you looked at hard and cleared, or something you
consciously let slide. Otherwise stop at "No findings."

"No findings." means nothing follows that asks the author to do or answer anything. If you
have a nit or a question for the body, you have a finding: write it as the body and do not
open with "No findings." (back-testing caught this twice: "No findings." followed by two
findings).

Never post, in any review body:

- what you loaded or which method you followed ("Reviewed with the team-pr-review
  method, knowledge base loaded: …");
- the functions, call sites, or files you traced;
- which of the PR description's claims you confirmed;
- checks that came back clean ("no design tells", "no reimplemented dependency",
  "tests use domain names");
- praise, or a restatement of what the PR does.

Verification is the job, not the output. The team measured it: 17 of 25 posted reviews
had nothing to flag and averaged 930 characters of the above, and the reaction was "a
long comment that basically says lgtm". An author who reads a paragraph and finds no
action in it stops reading the reviews that do have one.

A re-review with nothing new is exactly: `Re-review: no new findings.` If an earlier
finding of yours was fixed, add "Earlier finding resolved." and nothing more.

A review WITH findings keeps its body to one verdict sentence plus anything that is not
diff-anchorable. The findings themselves carry the detail.

(Local mode is different: the report's "What I checked and let go" paragraph stays,
because the person who asked for it is reading on purpose.)

## Calibration test before posting

For each comment ask: *would a respected senior engineer on this team, with limited time,
have typed this?* If the honest answer is "they'd have let it go," delete it. Review value
is measured by what the author does next, not by comment count.
