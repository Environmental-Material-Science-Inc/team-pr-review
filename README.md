# team-pr-review

A pull-request review bot for Claude Code that learns its standards from your team's own
review threads, then reviews against them.

Most review bots apply generic rules and produce noise. This one reads what your senior
reviewers wrote on merged PRs, keeps the rules they repeat and the complaints they
dismissed, and stays quiet when nothing matters.

## What is in the box

Everything under `template/` is meant to be copied into your repository.

| Path | Purpose |
|---|---|
| `.claude/skills/learn-from-reviews/` | Extracts merged-PR review threads with `gh`, distills them into norms with evidence, and opens a PR with the update. Includes the scaffold for a new knowledge base. |
| `.claude/skills/team-pr-review/` | The review method: load the norms that match the diff, find issues, drop anything on the do-not-flag list, post one review. |
| `.claude/skills/team-pr-review/scripts/` | A validator and renderer for findings files, with tests. Node, no dependencies. |
| `.claude/commands/` | `/team-review`, `/learn-from-reviews`, `/backtest-review`. |
| `.github/workflows/claude-review.yml` | Runs the review on every non-draft PR and on `@claude review` comments. |
| `.github/scripts/claude-review-preflight.sh` | Decides whether a run is worth paying for. Skips drafts, merged PRs, and pushes that leave the diff unchanged. |
| `.github/workflows/review-knowledge-update.yml` | Weekly job that distills new review threads and opens a PR. |
| `.github/workflows/review-*-tests.yml` | Tests for the preflight script and the skill scripts. |

The knowledge base itself lives in `.claude/review-knowledge/` in your repository. It is
not shipped here, because it is specific to each team.

## Install

1. Copy the template into your repository:

   ```sh
   cp -r template/. /path/to/your/repo/
   ```

2. Add an `ANTHROPIC_API_KEY` secret to the repository.
3. In the repository's Actions settings, enable "Allow GitHub Actions to create and
   approve pull requests". The weekly knowledge update needs it to open its PR.
4. Bootstrap the knowledge base from your merged PRs. In Claude Code, inside your repo:

   ```
   /learn-from-reviews
   ```

   The first run copies the scaffold, reads your linter and CI config to record what
   machines already enforce, reserves a holdout set of PRs, and opens a PR with the first
   norms. Nothing becomes a norm until your team merges that PR.

5. Merge the workflows to your default branch. The review action refuses to run from a
   workflow file that differs from the default branch, so the bot starts on the next PR.

## Use

- Open a PR. The bot posts one review, as a comment, never an approval or a change request.
- Comment `@claude review` to force a review on a draft or after a merge-only push.
- Run `/team-review 123` locally for a markdown report with no posting.
- Run `/backtest-review` to score the reviewer against the holdout PRs.

## How a norm is formed

A rule enters the knowledge base only with a quoted human review comment behind it. One
comment is an anecdote and stays out of reviews. Two comments, or one plus agreement in
the codebase, make it usable. Three comments or two reviewers make it established. When a
human dismisses a bot finding, that dismissal becomes a do-not-flag entry. The format is in
`template/.claude/skills/learn-from-reviews/references/norm-format.md`, and
`examples/norms/example.md` shows one entry.

## Requirements

- Claude Code and the `anthropics/claude-code-action` GitHub Action
- `gh` and `jq` for extraction
- Node 24 for the findings scripts
- Python 3 with PyYAML on the runner, used by the weekly update job

## Tests

```sh
scripts/test.sh
```

This runs the preflight decision tests against a stubbed `gh` and the Node tests for the
findings scripts. It needs a git checkout with at least one commit.

## Known limits

- The examples and the default topic buckets come from an Elixir and Phoenix codebase.
  The method is language-neutral, but expect to rename topics at bootstrap.
- The workflows pin a model name in `claude_args`. Change it to the model you use.
- The review workflow matches reviews by the `claude[bot]` login.
