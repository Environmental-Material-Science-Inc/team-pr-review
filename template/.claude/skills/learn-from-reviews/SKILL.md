---
name: learn-from-reviews
description: Distill the team's real review standards from merged-PR review threads into the .claude/review-knowledge/ knowledge base. Use for "/learn-from-reviews", "update the review knowledge", or when bootstrapping the review system in a new repo.
---

# Learn from reviews

Turn the team's actual PR review activity into evidence-backed norms the `team-pr-review`
skill consumes. Everything learned must trace to verbatim human comments; nothing enters
the knowledge base on your own judgment alone, and every update ships as a PR the team
approves.

## Bootstrap (first run in a repo)

If `.claude/review-knowledge/` doesn't exist, copy the scaffold from `templates/` in this
skill, then generate `machine-enforced.md` by reading the repo's linter configs and CI
workflows (whatever exists: credo/eslint/rubocop/clippy, format checks, security
scanners) — that file lists what CI already catches so the reviewer never duplicates it.
Add `.claude/review-knowledge/.cache/` to the repo's `.gitignore`.

## Phase A — Extract (deterministic)

Run `scripts/extract_prs.sh` (bash + gh + jq; requires gh auth). It caches one JSON per
merged PR under `.claude/review-knowledge/.cache/` and rebuilds `summary.tsv`. Idempotent;
`--limit`/`--since` control the window (the state.yaml cursor is the default since).
Holdout PRs ARE extracted (back-testing needs their human comments) — they are excluded
from *distillation*, not from the cache.

First run only: reserve a holdout set before distilling — ~30 PRs stratified by
`human_inline` in summary.tsv (10 dense, 10 median, 10 light, skewing recent); record
them in `state.yaml: holdout_prs`. Never distill from them afterwards.

## Phase B — Distill (you)

Work newest-first in batches of ~10 PRs from the cache, skipping `processed_prs` and
`holdout_prs` from `state.yaml`. Full procedure: `references/distillation.md`. The core
discipline:

- Only HUMAN comments carry normative weight. Bot-opened threads with human replies are
  calibration data: a human dismissal becomes a `do-not-flag.md` entry; human agreement
  is mild supporting evidence.
- Keep a candidate norm only if it's repo-specific (involves a repo construct, or the
  team's stance differs from community default) or generic-but-recurring here. Drop
  anything `machine-enforced.md` covers.
- Dedup semantically against existing norm IDs — append evidence, don't duplicate.
  Reviewer disagreement → `contested`, excluded from review use.
- Validate each promoted norm against the codebase (grep prevalence, follow vs violate)
  and record the counts in the entry.
- Entry format and confidence ladder: `references/norm-format.md`. Respect topic-file
  size budgets (~8KB) — merge and prune before adding.

## Phase C — Publish

1. Update `norms/*.md`, `candidates.md`, `do-not-flag.md`, `voice.md` (add exemplar
   comments sparingly), and the norm directory + routing in `index.md`.
2. Update `state.yaml`: append processed PR numbers, advance `last_learned_merged_at` to
   the newest distilled PR's merge time.
3. Branch `review-knowledge/learn-YYYY-MM-DD`, commit, open a PR. Body lists: new norms
   (with one evidence quote each), evidence-strengthened norms, contested items needing a
   human call, new do-not-flag entries. The team merging this PR is what makes the
   knowledge authoritative.

First run only: if the repo has pre-existing style docs, audit them against the distilled
norms + codebase (verified / contradicted / unverifiable per claim) and include the audit
in the PR body.
