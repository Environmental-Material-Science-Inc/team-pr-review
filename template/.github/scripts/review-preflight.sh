#!/usr/bin/env bash
#
# Decides whether the PR review should run, and records why when it shouldn't.
#
# Lives outside the review workflow on purpose. Some review actions refuse to run when the
# workflow file that invoked them differs from the copy on the default branch, which means
# a PR editing that file can never be reviewed by the bot. Keeping the decision logic here
# means changes to it are testable on a real PR, and locally via test/run-tests.sh.
#
# Inputs (environment):
#   PR_NUMBER, GITHUB_REPOSITORY, GH_TOKEN  — required
#   REVIEW_MENTION                          — handle that requests a review in a comment
#                                             (default @review-bot)
#   REVIEW_BOT_LOGIN                        — login the bot posts reviews as
#                                             (default github-actions[bot])
#   REVIEW_WORKFLOW_FILE                    — set only when the review action requires the
#                                             workflow file to match the default branch;
#                                             empty skips that gate
#   DEFAULT_BRANCH                          — branch that gate compares against
#   EVENT_NAME                              — pull_request | issue_comment
#   COMMENT_BODY                            — issue_comment only
#   GITHUB_OUTPUT, GITHUB_STEP_SUMMARY      — default to throwaway files off-runner
#
# Outputs: should_review=true|false, started_at=<epoch>,
#          last_reviewed_sha=<sha> (only when an earlier review of ours exists)
set -euo pipefail

: "${GITHUB_OUTPUT:=$(mktemp)}"
: "${GITHUB_STEP_SUMMARY:=$(mktemp)}"
: "${COMMENT_BODY:=}"
: "${EVENT_NAME:=pull_request}"
: "${REVIEW_MENTION:=@review-bot}"
: "${REVIEW_BOT_LOGIN:=github-actions[bot]}"
: "${REVIEW_WORKFLOW_FILE:=}"
: "${DEFAULT_BRANCH:=}"

# Both values are interpolated into a regex and a jq filter below, so keep them to the
# characters GitHub logins can contain.
[[ "$REVIEW_MENTION" =~ ^@[A-Za-z0-9-]+$ ]] || { echo "invalid REVIEW_MENTION: $REVIEW_MENTION" >&2; exit 2; }
[[ "$REVIEW_BOT_LOGIN" =~ ^[A-Za-z0-9-]+(\[bot\])?$ ]] || { echo "invalid REVIEW_BOT_LOGIN: $REVIEW_BOT_LOGIN" >&2; exit 2; }

review() { echo "should_review=true" >> "$GITHUB_OUTPUT"; exit 0; }

# Every decline is recorded in the job summary. The action exits 0 when it declines to
# run, so an unexplained skip is indistinguishable from a clean run.
skip() {
  echo "should_review=false" >> "$GITHUB_OUTPUT"
  echo "::notice title=Review skipped::$1"
  { echo "### Review skipped"; echo; echo "$1"; } >> "$GITHUB_STEP_SUMMARY"
  exit 0
}

echo "started_at=$(date -u +%s)" >> "$GITHUB_OUTPUT"

# Live state, not the webhook payload: that was captured when the run was queued, which is
# how a PR merged between push and run start still got reviewed.
pr=$(gh pr view "$PR_NUMBER" --repo "$GITHUB_REPOSITORY" --json state,isDraft,baseRefName)
state=$(jq -r .state <<<"$pr")
is_draft=$(jq -r .isDraft <<<"$pr")
base_ref=$(jq -r .baseRefName <<<"$pr")

[ "$state" = "OPEN" ] || skip "PR #$PR_NUMBER is $state — nothing to review."

# Token boundaries on both halves, so a longer handle that starts with the mention and
# "<mention> preview" don't start
# a paid review. A leading "-" still counts as a boundary, which is what lets "re-review"
# match.
force_review=false
if [ "$EVENT_NAME" = "issue_comment" ]; then
  # The ask is looked for in the comment with the mention removed, so a handle that itself
  # contains "review" is not mistaken for the request.
  body_lc=$(tr '[:upper:]' '[:lower:]' <<<"$COMMENT_BODY")
  mention_lc=$(tr '[:upper:]' '[:lower:]' <<<"$REVIEW_MENTION")
  ask=${body_lc//"$mention_lc"/ }
  grep -Eiq "(^|[^[:alnum:]_])${REVIEW_MENTION}([^[:alnum:]_-]|\$)" <<<"$COMMENT_BODY" \
    && grep -Eq '(^|[^[:alnum:]_])re-?view(s|ed|ing)?([^[:alnum:]_]|$)' <<<"$ask" \
    || skip "Comment doesn't ask for a review from $REVIEW_MENTION — ignoring."
  force_review=true
fi

# An explicit request overrides the draft and redundancy checks, but never the
# workflow-file gate below — the action cannot run at all in that state, so honouring the
# request would just fail the assertion step.
if [ "$force_review" = false ]; then
  [ "$is_draft" = "false" ] || skip "PR #$PR_NUMBER is a draft."
fi

# The gate itself. Compared by git blob SHA over the API rather than with `git fetch`: the
# checkout sets persist-credentials: false, so the remote has no credentials and any fetch
# dies with "could not read Username".
wf=$REVIEW_WORKFLOW_FILE
if [ -n "$wf" ]; then
  remote_wf=$(gh api "repos/$GITHUB_REPOSITORY/contents/$wf?ref=$DEFAULT_BRANCH" --jq .sha 2>/dev/null || echo "")
  if [ "$remote_wf" != "$(git hash-object "$wf")" ]; then
    skip "This PR modifies $wf, so the review action will refuse to run (it requires the workflow file to match the default branch). Expected — the change takes effect once merged. Review this PR by hand."
  fi
fi

# The commit our newest review targeted, if any. Handed to the reviewer so a re-review
# reads the delta since its last pass instead of guessing at it. Without it the bot has
# reported "the head hasn't moved" about pushes that had changed the diff.
# `--jq` runs per page under `--paginate`, so aggregate in the shell.
last_sha=$(gh api "repos/$GITHUB_REPOSITORY/pulls/$PR_NUMBER/reviews" --paginate \
             --jq ".[] | select(.user.login==\"$REVIEW_BOT_LOGIN\") | .commit_id" | tail -n1)
[ -n "$last_sha" ] || review
echo "last_reviewed_sha=$last_sha" >> "$GITHUB_OUTPUT"

# Past the gate the request can be honoured, skipping the redundancy check.
[ "$force_review" = false ] || review

# Re-review only when the PR's own diff moved. Merging the base branch fires synchronize but
# leaves the effective diff identical, and each of those runs is a paid review that
# reports only "unrelated base-branch changes".
#
# The checked-out commit, not the API's headRefOid: a push landing between checkout and now
# would name a commit this run never saw. It is also the commit the reviewer actually reads.
head_sha=$(git rev-parse HEAD)

# Three-dot compare, computed server-side against the same base for both SHAs, so a merge
# from the base cancels out. Any truncation on a huge diff is identical for both sides,
# which keeps the comparison valid.
effective_diff() {
  gh api "repos/$GITHUB_REPOSITORY/compare/${base_ref}...$1" --paginate \
    --jq '.files[]? | "\(.filename)\n\(.patch // "")"' | sha256sum | cut -d' ' -f1
}
# A force-push can leave the previously reviewed commit unreachable — the compare 404s, and
# an unprovable diff means review.
head_diff=$(effective_diff "$head_sha") || review
last_diff=$(effective_diff "$last_sha") || review
if [ "$head_diff" = "$last_diff" ]; then
  skip "No change to the PR's effective diff since the last review (${last_sha:0:8}) — most likely a merge from $base_ref. Comment \`$REVIEW_MENTION review\` to force one."
fi

review
