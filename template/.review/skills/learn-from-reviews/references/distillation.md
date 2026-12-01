# Distillation procedure

Input: cached PR JSONs (`.cache/pr-N.json`), existing knowledge base. Output: updated
norms with evidence. Work in batches of ~10 PRs, newest first, skipping `processed_prs`
and `holdout_prs`.

## Per batch

1. **Read** each PR's title, cleaned body, review bodies, and threads. For each HUMAN
   comment, note: what was flagged, the reviewer's reasoning, the author's response, and
   the outcome (code changed? reviewer convinced otherwise? unresolved?). A comment the
   author successfully pushed back on is evidence for the AUTHOR's position, not the
   reviewer's.
2. **Classify** each substantive comment into a topic bucket (for example language / data /
   web / testing / domain / process; use the topics in `index.md`) and sketch the candidate norm it implies, with the quote.
3. **Filter** — a candidate survives only if:
   - it names a repo construct (in-house macro/helper/convention), OR
   - the team's stance is stricter than or different from community default, OR
   - it's generic advice that RECURS across PRs here (mark "commonly missed"), AND
   - it is not already covered by `machine-enforced.md`, AND
   - it is actually a norm (generalizable), not a one-off fact about one PR's bug.
   Domain-knowledge corrections (business rules, data lifecycle) go to `norms/domain.md`
   as facts with their source thread — they're what makes the reviewer sound senior.
4. **Dedup/merge** — semantic match against every existing norm ID (topic files AND
   candidates.md). Match → append evidence, recompute confidence per the ladder. Conflict
   between reviewers → `contested`, both quotes, excluded from review use.
5. **CR-dismissal mining** — for threads with `cr_with_human_reply: true`: human dismissal
   → new/strengthened `do-not-flag.md` entry quoting the dismissal; human agreement →
   mild supporting evidence only (never sole evidence for a norm).

## After all batches

6. **Codebase validation** — for each new/changed norm, grep the repo for follow vs
   violate counts; record a `prevalence` line. Widely-violated norms are `aspirational`
   (cap: emerging). Norms contradicted by dominant practice AND thin evidence: leave in
   candidates with a note — the team decides in the PR.
7. **Voice** — nominate up to 6 verbatim exemplar comments (tone-defining, not
   norm-defining) for `voice.md`; keep the total at ~6, replacing weaker exemplars.
8. **Size budgets** — topic files ≤ ~8KB: merge overlapping norms, tighten rationales,
   move the weakest to candidates. `index.md` norm directory stays one line per norm.
9. **Self-check before publishing** — every new norm: quote + permalink present? positive
   imperative? correct topic file? ID unique? confidence justified by the evidence count?
   Anything failing goes to candidates.md instead.
