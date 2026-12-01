# Do not flag

Anti-noise calibration. Every prospective review comment is checked against this list
before being emitted; a match kills the comment. Entries carry provenance where they come
from a real human dismissal in this repo. Universal entries (dnf-u*) ship with the skill
scaffold; repo entries (dnf-0*) are added by `/learn-from-reviews` from observed
dismissals of bot/reviewer findings.

## Universal (ship with scaffold)

### dnf-u1 — Anything machine-enforced
- rule: If `machine-enforced.md` covers it, CI will catch it. Say nothing.

### dnf-u2 — Pre-existing code the diff didn't touch
- rule: Only changed lines and their direct consequences are in scope. Adjacent sins are
  not this PR's problem. Exception: the change makes an existing latent bug live.

### dnf-u3 — Speculative scale/performance concerns
- rule: No "this could be slow with large N" without evidence N is large here (query on a
  known-large table, hot path, measured complaint). Perf comments need a concrete scenario.

### dnf-u4 — Defensive handling of impossible states
- rule: Don't request nil-checks/guards for data guaranteed by upstream validation, DB
  constraints, or pattern-matched contracts. Trust the type flow; flag only when the
  guarantee genuinely doesn't exist.

### dnf-u5 — Doc/comment padding
- rule: Don't ask for @moduledoc/@doc/comments on self-evident code. Docs are requested
  only when a reader demonstrably needs context the code can't give.

### dnf-u6 — Library/tool substitutions
- rule: Don't suggest swapping working, team-chosen libraries for popular alternatives.
  Consistency with the codebase beats ecosystem fashion.

### dnf-u7 — Decisions already explained
- rule: If the PR body, a code comment, or a review thread already explains why the code
  is the way it is (domain rule, deliberate tradeoff), don't re-litigate it. A genuine
  question is allowed only if the explanation itself doesn't hold up.

### dnf-u8 — Style preferences with no team evidence
- rule: If a style opinion isn't backed by a norm in this knowledge base or by the
  machine-enforced set, it's a personal preference. Drop it.

## Repo-specific (added by /learn-from-reviews)

_(none yet)_
