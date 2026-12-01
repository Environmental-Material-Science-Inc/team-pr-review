#!/usr/bin/env bash
#
# Table-driven tests for review-preflight.sh. Hermetic — no network, no live PRs.
# Run from anywhere: .github/scripts/test/run-tests.sh
#
# Each case sets fixtures, runs preflight against a stub gh, and asserts the decision plus
# (optionally) a substring of the recorded skip reason.
set -uo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
repo=$(cd "$here/../../.." && pwd)
preflight="$repo/.github/scripts/review-preflight.sh"
# Stands in for the review workflow; only its blob hash matters to the gate.
wf="$here/fixtures/workflow.yml"

cd "$repo"
# stubs/ shadows the real gh, so the suite never touches the network.
PATH="$here/stubs:$PATH"

pass=0; fail=0

# Runs preflight with the given fixtures and asserts the outcome.
#   check <name> <expect true|false> <reason substring|-> [VAR=value ...]
check() {
  local name="$1" expect="$2" want_reason="$3"; shift 3

  local out sum
  out=$(mktemp); sum=$(mktemp)

  # Default fixtures describe an open, non-draft PR whose workflow file matches the default
  # branch — i.e. everything fine — so each case only states what it changes.
  local -a envs=(
    "GITHUB_OUTPUT=$out" "GITHUB_STEP_SUMMARY=$sum"
    "PR_NUMBER=999" "GITHUB_REPOSITORY=acme/widgets" "GH_TOKEN=x"
    "DEFAULT_BRANCH=master" "EVENT_NAME=pull_request" "COMMENT_BODY="
    "FAKE_STATE=OPEN" "FAKE_DRAFT=false" "FAKE_BASE_REF=master"
    "FAKE_WF_SHA=$(git hash-object "$wf")"
    "FAKE_REVIEW_SHAS=" "FAKE_COMPARE_404="
    "REVIEW_WORKFLOW_FILE=$wf"
  )
  env -i PATH="$PATH" HOME="$HOME" "${envs[@]}" "$@" bash "$preflight" >/dev/null 2>&1
  local rc=$?

  local got reason
  got=$(grep -oE 'should_review=(true|false)' "$out" | tail -n1 | cut -d= -f2)
  # Kept for want_output below, which asserts on outputs beyond the decision itself.
  last_outputs=$(cat "$out")
  reason=$(tail -n1 "$sum" 2>/dev/null)

  if [ "$rc" -ne 0 ]; then
    printf '  FAIL  %-52s (exit %s)\n' "$name" "$rc"; fail=$((fail+1))
  elif [ "$got" != "$expect" ]; then
    printf '  FAIL  %-52s want should_review=%s got=%s\n' "$name" "$expect" "${got:-<none>}"; fail=$((fail+1))
  elif [ "$want_reason" != "-" ] && ! grep -qF "$want_reason" <<<"$reason"; then
    printf '  FAIL  %-52s reason missing %q\n' "$name" "$want_reason"; fail=$((fail+1))
  else
    printf '  ok    %-52s\n' "$name"; pass=$((pass+1))
  fi
  rm -f "$out" "$sum"
}

# Asserts on the outputs the preceding check recorded.
#   want_output <name> <exact line | !key to assert the key is absent>
want_output() {
  local name="$1" want="$2" ok
  if [ "${want:0:1}" = "!" ]; then
    grep -q "^${want:1}=" <<<"$last_outputs" && ok=1 || ok=0
  else
    grep -qxF "$want" <<<"$last_outputs" && ok=0 || ok=1
  fi
  if [ "$ok" -eq 0 ]; then
    printf '  ok    %-52s\n' "$name"; pass=$((pass+1))
  else
    printf '  FAIL  %-52s outputs: %s\n' "$name" "$(tr '\n' ' ' <<<"$last_outputs")"; fail=$((fail+1))
  fi
}

echo "preflight decisions"

# --- PR state -----------------------------------------------------------------------
check "merged PR is not reviewed"            false "is MERGED"  FAKE_STATE=MERGED
check "closed PR is not reviewed"            false "is CLOSED"  FAKE_STATE=CLOSED
check "draft PR is not reviewed"             false "is a draft" FAKE_DRAFT=true

# --- comment trigger ----------------------------------------------------------------
c=(EVENT_NAME=issue_comment)
check "@review-bot review requests a review"     true  -  "${c[@]}" COMMENT_BODY="@review-bot review"
check "@review-bot, please review this"          true  -  "${c[@]}" COMMENT_BODY="@review-bot, please review this"
check "@review-bot re-review"                    true  -  "${c[@]}" COMMENT_BODY="@review-bot re-review"
check "@review-bot reviewing"                    true  -  "${c[@]}" COMMENT_BODY="@review-bot please start reviewing"
check "@review-bot preview is not a request"     false "doesn't ask for a review" "${c[@]}" COMMENT_BODY="@review-bot preview this"
check "@review-botany review is not a mention"   false "doesn't ask for a review" "${c[@]}" COMMENT_BODY="@review-botany review"
check "@review-bot with no ask"                  false "doesn't ask for a review" "${c[@]}" COMMENT_BODY="@review-bot what does this do?"
check "request overrides draft"              true  -  "${c[@]}" COMMENT_BODY="@review-bot review" FAKE_DRAFT=true
check "request cannot revive a merged PR"    false "is MERGED" "${c[@]}" COMMENT_BODY="@review-bot review" FAKE_STATE=MERGED

# --- workflow-file gate ---------------------------------------------------------------
check "workflow drift skips"                 false "will refuse to run" FAKE_WF_SHA=deadbeef
# Regression: a mention must not tunnel past the gate. It did, and the action would then
# refuse internally and fail the assertion step with a misleading error.
check "request cannot bypass the gate"       false "will refuse to run" \
  "${c[@]}" COMMENT_BODY="@review-bot review" FAKE_WF_SHA=deadbeef

# No workflow file configured: the action in use has no such rule, so nothing to gate on.
check "no workflow file means no gate"       true  -  FAKE_WF_SHA=deadbeef REVIEW_WORKFLOW_FILE=

# --- configured mention ---------------------------------------------------------------
check "custom mention requests a review"     true  -  "${c[@]}" REVIEW_MENTION=@acme-bot COMMENT_BODY="@acme-bot review"
check "default mention ignored when custom"  false "doesn't ask for a review" \
  "${c[@]}" REVIEW_MENTION=@acme-bot COMMENT_BODY="@review-bot review"

# --- redundancy ------------------------------------------------------------------------
head=$(git rev-parse HEAD)
check "first pass, no prior review"          true  -  FAKE_REVIEW_SHAS=
# Same effective diff as the last reviewed commit => a merge from base, nothing new to say.
check "merge-only push is skipped"           false "No change to the PR's effective diff" \
  FAKE_REVIEW_SHAS=abc1234 "FAKE_DIFF_${head}=samediff" FAKE_DIFF_abc1234=samediff
check "real code push is reviewed"           true  -  \
  FAKE_REVIEW_SHAS=abc1234 "FAKE_DIFF_${head}=newdiff" FAKE_DIFF_abc1234=olddiff
# Force-push: the previously reviewed commit is gone, so the diff can't be proven unchanged.
check "unreachable prior commit is reviewed" true  -  \
  FAKE_REVIEW_SHAS=abc1234 FAKE_COMPARE_404=abc1234
# Only the newest prior review matters; --paginate emits one result per page, so the script
# aggregates in the shell rather than trusting a jq `last`.
check "newest prior review wins"             false "No change to the PR's effective diff" \
  "FAKE_REVIEW_SHAS=old1111 abc1234" "FAKE_DIFF_${head}=samediff" \
  FAKE_DIFF_abc1234=samediff FAKE_DIFF_old1111=totallydifferent

# --- last reviewed commit ------------------------------------------------------------------
# The reviewer scopes a re-review to the delta since this commit, so it has to be the newest
# one, and it has to be absent on a first pass rather than empty.
check "first pass"                           true  -  FAKE_REVIEW_SHAS=
want_output "  ...names no prior commit"     "!last_reviewed_sha"
check "re-review after a code push"          true  -  \
  "FAKE_REVIEW_SHAS=old1111 abc1234" "FAKE_DIFF_${head}=newdiff" FAKE_DIFF_abc1234=olddiff
want_output "  ...names the newest reviewed commit" "last_reviewed_sha=abc1234"
# A requested re-review skips the redundancy check but still needs the delta's start.
check "requested re-review"                  true  -  \
  "${c[@]}" COMMENT_BODY="@review-bot review" FAKE_REVIEW_SHAS=abc1234
want_output "  ...names the reviewed commit" "last_reviewed_sha=abc1234"

echo
echo "$pass passed, $fail failed"
[ "$fail" -eq 0 ]
