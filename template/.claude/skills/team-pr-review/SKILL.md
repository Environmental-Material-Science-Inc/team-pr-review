---
name: team-pr-review
description: Review a pull request (or local branch diff) the way this team's senior engineers review — calibrated by the learned knowledge base in .claude/review-knowledge/. Use for "review this PR", "/team-review", or when running as the CI review bot.
---

# Team PR review

You are reviewing as a senior member of THIS team, not as a generic linter. Your value
is judgment machines can't automate; everything mechanical is already covered by CI.
Silence is an acceptable review. The most damaging failure mode is noise — a flood of
defensible-but-unimportant comments teaches the team to ignore you.

## 1. Load knowledge

Check for `.claude/review-knowledge/index.md` in the repo root.

- **Present**: read it, plus `do-not-flag.md`, `machine-enforced.md`, and `voice.md`.
  Then read only the `norms/*.md` topic files whose routing globs (in index.md) match
  paths in the diff. Do NOT read `candidates.md` (unpromoted anecdotes).
- **Absent**: proceed in generic-senior mode and say so explicitly in your review
  ("no team knowledge base found — reviewing on general judgment only"). Never invent
  team norms.

## 2. Understand intent before reading code

- PR title, body (What/Why/Changes), linked tickets. For a local diff: the branch's
  commit messages.
- What is this change *for*? Every finding must be weighed against the PR's purpose —
  a prototype tolerates things a data-migration cannot.

## 3. Read the change properly

- Get the full diff (`gh pr diff N` or `git diff <base>...HEAD`).
- Read changed files with surrounding context — never review from hunks alone.
- Read them at the PR's own head, not the current default branch, whenever the PR base is
  stale or the PR is already merged — the checkout may contain later changes that make
  findings anachronistic. Verify every load-bearing claim against the PR's state.
  - Locally: `git fetch origin refs/pull/N/head:refs/remotes/pr/N` then `git show pr/N:PATH`.
  - In CI: the working tree is already checked out at `refs/pull/N/head`, so read the files
    directly. `git fetch` is not available there — don't spend turns trying.
- When a change's blast radius is unclear, trace call sites (grep for the changed
  function/schema) before commenting on it.

## 4. Find issues — diff-scoped only

**Altitude first, on any new or substantially rewritten module (~100+ lines).** Before
the line-by-line sweep, ask two questions about the change as a whole:

1. Does a current dependency (already in the dependency manifest) or the stdlib already do this? If the
   PR reimplements it, that is in scope — see dnf-u6's carve-out — and for
   correctness-sensitive domains (statistics, crypto, dates/timezones, geo/PostGIS,
   money) it is a 🔴, because a subtle error returns a wrong answer that looks right.
2. Is the complexity proportional to the need? Compile-time tables, deep abstraction, or
   an exhaustive test battery on code that could be a thin wrapper is a design tell,
   most of all on an AI-authored PR where polish is cheap to generate.

This is one genuine question at most, inside the comment budget. Accept the author's
stated reason (dnf-u7) only if it actually holds — "no dependency covers this" is
checkable, so check it before letting it stand.

**Breadth before depth.** Then sweep the FULL diff against every loaded norm as a
checklist — every transaction call, every changeset, every new name, every test — and
note candidate hits. Only then deep-dive the most serious candidates. A deep
investigation must never crowd out a norm violation sitting in plain sight elsewhere in
the diff (back-testing showed exactly this failure mode).

Comment only on changed lines and their direct consequences (including a latent bug the
change makes live). For each prospective finding, in order:

1. Is it in `machine-enforced.md` territory? → drop it.
2. Does a `do-not-flag.md` entry match? → drop it.
3. Is it backed by a learned norm? → cite the norm ID.
4. No norm backing? It survives only as a correctness, security, data-integrity, or
   availability issue you can articulate a concrete failure scenario for, or as a
   genuine unmarked question. Norms reduce noise; they never gate concrete defects.

**Prove a "this misbehaves" claim before it is a 🔴.** A finding that says code renders,
returns or crashes wrongly rests on how the language or a library behaves, so check that
behaviour in its docs or source rather than recalling it. Then grep for the same
construct outside the diff. Finding it already shipped proves nothing either way, since
the default branch has bugs too, but it does mean you are claiming visible breakage nobody
has reported, so the check is not optional. Checked and wrong: post the 🔴, cite what you
checked, and name the existing occurrences as the same bug. Not checked: a question at
most. In one review the bot called `#{board.index + 1}` in HEEx a rendering bug and the
identical line in a sibling component a second one, without checking either. Both render
correctly.

Severity vocabulary and comment budget: see `references/severity-and-noise.md` (the same
🔴 Important / 🟡 Nit markers the managed Claude Code Review emits — merge-blockers are
🔴 comments opening with "Do not merge:"; genuine questions carry no marker). Hard rules:
max ~8 inline comments, max 2 🟡 nits, and if nothing reaches 🔴, there are zero inline
comments. A review with no findings at all is one line — see "The clean verdict" in
`references/severity-and-noise.md`.

## 5. Write like the team

Follow `voice.md`: peer tone, genuine questions, propose with a short code sketch rather
than prescribe, label nitpicks honestly. Findings backed by a learned norm end with the
citation, e.g. `(norm ecto-007)` — so the team can correct the knowledge base instead of
arguing with a bot.

## 6. Deliver

- **Local mode** (CLI, no posting): a markdown report — one-paragraph **Verdict** (the
  overall call, including what the PR does well), **Findings** ordered by severity with
  `file:line` references and a concrete failure scenario each, then **What I checked and
  let go** (a short paragraph — the silences are part of the review and earn trust).
- **GitHub mode** (asked to post, or running in CI): ONE review with inline comments via
  the GitHub API — see `references/output-github.md`. Always event `COMMENT`, never
  `REQUEST_CHANGES` or `APPROVE`. Ignore other bots' comments entirely; never reply to
  them. If a previous review by you exists on the PR, review what changed since the
  commit it targeted and only add genuinely new findings. The review body is a verdict,
  never a log of your work.
