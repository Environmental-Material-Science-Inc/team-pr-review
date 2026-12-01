# Back-testing the reviewer

Scores the team-pr-review skill against PRs it has never learned from. For each holdout PR
(the PR numbers you were given, else `holdout_prs` in
`.review/knowledge/state.yaml`):

1. Check out the commit the first human review actually targeted — the earliest human
   review's `commit_id` field on the review object (fall back to the head SHA when no
   reviews exist) — in a temporary read-only git worktree. Never infer the SHA from push
   timestamps (wrong under force-pushes or delayed reviews), and never review the final
   head — that grades the reviewer against code that already incorporates the feedback.
2. Run the team-pr-review skill method BLIND — do not open the PR's review threads,
   comments, or the cached `.cache/pr-N.json` during the review itself.
3. Save the review output to `.review/knowledge/.cache/validation-artifacts/<run-id>/pr-N.md`
   (gitignored — only the aggregate report gets committed).

Then a separate comparison pass: load the actual human comments (from `.cache/pr-N.json`)
and semantically match findings. Score per PR and aggregate:
- recall of substantive human inline comments (target ≥ 50%)
- findings humans explicitly dismissed elsewhere that we re-raised (target ≤ 10%)
- comments per PR (target: median ≤ 5)
- findings in machine-enforced territory (target: zero)

Write the report to `.review/knowledge/.cache/validation-artifacts/backtest-<date>.md`
(gitignored — validation output is development/QA material, not part of the committed
knowledge base). When a run informs a decision, post its summary on the relevant PR.
Include per-PR match tables and the misses that matter most. Do not update norms from
holdout data — report only.
