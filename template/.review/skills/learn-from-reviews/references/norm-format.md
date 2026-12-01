# Norm entry format

Norms live in `.review/knowledge/norms/<topic>.md`, one `###` section per norm,
markdown throughout (humans review these files in PRs; diffs must read naturally).

```markdown
### data-007 — Wrap multi-step writes in the project's transaction helper
- status: active · confidence: established · applies: review+authoring · scope: src/**
- rule: Wrap multi-step database work in `with_transaction`. (Positive imperative: say what TO do.)
- rationale: The helper rolls back and reports errors the same way everywhere; the team
  flags hand-rolled begin/commit blocks as a generated-code tell.
- evidence:
  - PR #123 (reviewer-login, 2026-01-15): "I'd recommend `with_transaction` in new code,
    the manual begin/commit here skips our error reporting" <https://github.com/ORG/REPO/pull/123#discussion_rNNN>
  - prevalence 2026-07: 41 call sites use the helper, 2 legacy manual blocks
```

Field rules:

- **ID** — `<topic>-NNN`, assigned once, never reused or renumbered. Reviews cite it
  (`(norm data-007)`), so renaming breaks audit trails.
- **status** — `active` | `contested` (excluded from reviews; reviewers disagree — keep
  both quotes in evidence) | `retired` (superseded; keep the entry, one line why).
- **confidence** —
  - `anecdote`: 1 human comment → lives in `candidates.md`, NOT in a topic file.
  - `emerging`: 2 comments, or 1 comment + strong codebase corroboration → usable in
    reviews, cited as "team preference".
  - `established`: 3+ comments or 2+ distinct reviewers → cited firmly.
  - Aspirational norms (stated but widely violated in code) cap at `emerging` and say
    `aspirational` in the rationale.
- **applies** — `review`, `authoring`, or `review+authoring`. Phrase every rule as a
  positive imperative so the future authoring skill can consume the same entry unchanged.
- **scope** — path glob(s) where the norm is checkable.
- **evidence** — verbatim quote (trim with `…`, never paraphrase inside quotes), author,
  date, permalink. Every norm needs ≥1 quote; add new evidence to existing entries rather
  than writing near-duplicate norms. Prevalence lines record the grep result that
  validated the norm against the codebase, with the date.

Do-not-flag entries (`do-not-flag.md`) are the same shape, minus confidence/applies:
ID (`dnf-NNN`), rule, and a `source:` line quoting the human dismissal that justified it.

Domain FACTS (in `norms/domain.md`) and voice EXEMPLARS (`voice.md`) deliberately use a
lighter format than norms. Facts are one-liners with `(PR #N, author)` attribution — they
are context a reviewer verifies against code before relying on, not enforced rules, and
the verbatim thread is one `gh` call away in the extraction cache. Exemplars are verbatim
quotes with a source permalink. Neither carries confidence or scope fields.
