# team-pr-review

A pull-request review bot that learns its standards from your team's own review threads,
then reviews against them. It works with any coding agent that can read files and run
shell commands, and with any programming language.

Most review bots apply generic rules and produce noise. This one reads what your senior
reviewers wrote on merged PRs, keeps the rules they repeat and the complaints they
dismissed, and stays quiet when nothing matters.

## How it is put together

The core is plain Markdown procedures, shell and Node scripts. Nothing in it names an
agent, a model or a language. The agent-specific parts are thin adapters.

| Path | Purpose |
|---|---|
| `template/.review/skills/learn-from-reviews/` | Procedure for extracting merged-PR review threads with `gh`, distilling them into norms with evidence, and opening a PR with the update. Includes the scaffold for a new knowledge base. |
| `template/.review/skills/team-pr-review/` | The review method: load the norms that match the diff, find issues, drop anything on the do-not-flag list, post one review. Also holds the back-testing procedure. |
| `template/.review/skills/team-pr-review/scripts/` | A validator and renderer for findings files, with tests. Node, no dependencies. |
| `template/.github/scripts/review-preflight.sh` | Decides whether a review run is worth paying for. Skips drafts, merged PRs, and pushes that leave the diff unchanged. |
| `template/.github/workflows/` | Tests for the preflight script and the skill scripts. |
| `adapters/claude-code/` | Skill and command shims for Claude Code, plus the review workflow and the weekly knowledge-update workflow built on `anthropics/claude-code-action`. This is the adapter that has run in production. |
| `adapters/generic/` | A section to paste into `AGENTS.md`, and a workflow skeleton that runs whatever headless agent command you configure. |

The knowledge base lives in `.review/knowledge/` in your repository. It is not shipped
here, because it is specific to each team.

## Install

1. Copy the core into your repository:

   ```sh
   cp -r template/. /path/to/your/repo/
   ```

2. Copy one adapter on top.

   **Claude Code**

   ```sh
   cp -r adapters/claude-code/. /path/to/your/repo/
   ```

   Add an `ANTHROPIC_API_KEY` secret. The workflows pin a model name in `claude_args`;
   change it to the model you use.

   **Any other agent**

   Paste `adapters/generic/AGENTS.md` into your agent instructions file, and copy
   `adapters/generic/.github/workflows/pr-review.yml` into `.github/workflows/`. Set the
   repository variable `REVIEW_AGENT_COMMAND` to your agent's headless command. The
   workflow writes the prompt to a file and passes its path in `$REVIEW_PROMPT_FILE`.
   This skeleton has not been run end to end, so expect to adjust it.

3. Bootstrap the knowledge base. Ask your agent to follow
   `.review/skills/learn-from-reviews/SKILL.md` (in Claude Code: `/learn-from-reviews`).
   The first run copies the scaffold, reads your linter and CI config to record what
   machines already enforce, reserves a holdout set of PRs, and opens a PR with the first
   norms. Nothing becomes a norm until your team merges that PR.

4. Merge the workflows to your default branch.

## Use

- Open a PR. The bot posts one review, as a comment, never an approval or a change request.
- Comment with the bot's mention and the word "review" to force a run on a draft or after
  a merge-only push. The mention is `@claude` in the Claude Code adapter and
  `@review-bot` in the generic one.
- Ask your agent to review a branch locally for a Markdown report with no posting.
- Follow `references/backtesting.md` in the review skill to score the reviewer against
  the holdout PRs.

## Configuration

`review-preflight.sh` reads three optional environment variables, set in the workflow.

| Variable | Default | Meaning |
|---|---|---|
| `REVIEW_MENTION` | `@review-bot` | Handle that requests a review in a PR comment. |
| `REVIEW_BOT_LOGIN` | `github-actions[bot]` | Login the bot posts as. Used to find its last review. |
| `REVIEW_WORKFLOW_FILE` | empty | Set it only if your review action refuses to run when its workflow file differs from the default branch. The preflight then skips such PRs with an explanation. |

## How a norm is formed

A rule enters the knowledge base only with a quoted human review comment behind it. One
comment is an anecdote and stays out of reviews. Two comments, or one plus agreement in
the codebase, make it usable. Three comments or two reviewers make it established. When a
human dismisses a bot finding, that dismissal becomes a do-not-flag entry. The format is in
`template/.review/skills/learn-from-reviews/references/norm-format.md`, and
`examples/norms/example.md` shows one entry.

Topics are yours to name. The scaffold starts with language, data, web, testing, domain
and process, and the bootstrap step adapts them to your stack.

## Requirements

- A coding agent that can read files, write files and run `gh` and `git`
- `gh` and `jq`
- Node 24 for the findings scripts
- Python 3 with PyYAML on the runner, for the weekly update workflow in the Claude Code
  adapter

## Tests

```sh
scripts/test.sh
```

This runs the preflight decision tests against a stubbed `gh` and the Node tests for the
findings scripts. It needs a git checkout with at least one commit.

## Known limits

- Only the Claude Code adapter has been used on real pull requests. The generic workflow
  is a starting point.
- There is no generic version of the weekly knowledge-update workflow yet. Without the
  Claude Code adapter, run the learn-from-reviews procedure by hand or on your own
  schedule.
- The extraction script treats a fixed list of bot logins as non-human. Add your review
  bot's login to `extract_prs.sh` if it is missing.
- GitHub only. The scripts call `gh` throughout.

## Licence

MIT. See `LICENSE`.
