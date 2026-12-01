#!/usr/bin/env bash
# extract_prs.sh — deterministic extraction of merged-PR review data for /learn-from-reviews.
#
# Pulls merged PRs (newest first), fetches review threads + reviews + body per PR via one
# GraphQL call each, filters bot noise, and caches one JSON per PR under
# .claude/review-knowledge/.cache/pr-<N>.json. Idempotent: cached PRs are skipped, so
# re-runs only fetch new PRs. Also maintains .cache/summary.tsv for stratification.
#
# Usage: extract_prs.sh [--limit N] [--since ISO8601] [--force]
#   --limit  max merged PRs to consider (default 120)
#   --since  only PRs merged at/after this date; defaults to state.yaml cursor if set
#   --force  refetch even if cached
set -euo pipefail

LIMIT=120
SINCE=""
FORCE=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --limit) [[ $# -ge 2 ]] || { echo "usage: --limit N" >&2; exit 1; }; LIMIT="$2"; shift 2 ;;
    --since) [[ $# -ge 2 ]] || { echo "usage: --since ISO8601" >&2; exit 1; }; SINCE="$2"; shift 2 ;;
    --force) FORCE=1; shift ;;
    *) echo "unknown arg: $1" >&2; exit 1 ;;
  esac
done

REPO=$(gh repo view --json nameWithOwner -q .nameWithOwner)
OWNER=${REPO%/*}
NAME=${REPO#*/}
KDIR=".claude/review-knowledge"
CACHE="$KDIR/.cache"
mkdir -p "$CACHE"

# Default --since from the learning cursor, if present.
if [[ -z "$SINCE" && -f "$KDIR/state.yaml" ]]; then
  cursor=$(sed -n 's/^last_learned_merged_at: *\([^ #]*\).*/\1/p' "$KDIR/state.yaml" | tr -d '"')
  [[ "$cursor" != "null" && -n "$cursor" ]] && SINCE="$cursor"
fi

search="is:merged"
[[ -n "$SINCE" ]] && search="is:merged merged:>=$SINCE"

echo "repo=$REPO limit=$LIMIT since=${SINCE:-<none>}" >&2
mapfile -t numbers < <(gh pr list --state merged --search "$search" --limit "$LIMIT" \
  --json number -q '.[].number')
echo "found ${#numbers[@]} merged PRs" >&2

QUERY='
query($owner:String!, $name:String!, $number:Int!) {
  repository(owner:$owner, name:$name) {
    pullRequest(number:$number) {
      number title body mergedAt baseRefName
      author { login }
      additions deletions changedFiles
      files(first:100) { nodes { path } pageInfo { hasNextPage } }
      reviews(first:50) { nodes { author { login } state body submittedAt url } pageInfo { hasNextPage } }
      reviewThreads(first:100) {
        pageInfo { hasNextPage }
        nodes {
          isResolved isOutdated path
          comments(first:50) { nodes { author { login } body path diffHunk createdAt url } pageInfo { hasNextPage } }
        }
      }
    }
  }
}'

# GraphQL reports app authors without the "[bot]" suffix the REST API adds ("claude",
# "linear"), so they are matched by name: the review bot's own reviews were being counted
# as substantive human reviews.
# jq transform: filter bots, keep bot-opened threads only when a human replied
# (labeled accept/dismiss examples), strip CodeRabbit blocks from the body,
# drop content-free reviews, and precompute per-PR stats.
JQ_TRANSFORM='
def is_bot: ((. // "ghost") | ascii_downcase) as $l |
  ($l | test("\\[bot\\]$")) or ($l | test("^(claude|coderabbitai|dependabot|renovate|github-actions|copilot|linear)"));
def lgtm_only: (. // "") | gsub("[[:space:]]+"; " ") | ascii_downcase |
  test("^ ?(lgtm|nice|great|ship it|looks good( to me)?)?[!. 👍🚀]*$");

.data.repository.pullRequest as $pr |
($pr.reviewThreads.nodes | map(
  . as $t |
  ($t.comments.nodes | map(. + {is_bot: (.author.login | is_bot), author: (.author.login // "ghost")})) as $cs |
  {path: $t.path, is_resolved: $t.isResolved, is_outdated: $t.isOutdated,
   opened_by_bot: ($cs[0].is_bot // false),
   has_human: ($cs | any(.is_bot | not)),
   comments: ($cs | map({author, is_bot, body, diff_hunk: .diffHunk, created_at: .createdAt, url}))}
  | select(.has_human)                       # drop all-bot threads
  | . + {cr_with_human_reply: (.opened_by_bot and .has_human)}
)) as $threads |
($pr.reviews.nodes | map(select((.author.login | is_bot | not) and ((.body | lgtm_only) | not))
  | {author: .author.login, state, body, submitted_at: .submittedAt, url})) as $reviews |
{
  number: $pr.number, title: $pr.title, merged_at: $pr.mergedAt,
  author: ($pr.author.login // "ghost"), base: $pr.baseRefName,
  size: {additions: $pr.additions, deletions: $pr.deletions, changed_files: $pr.changedFiles},
  files: [$pr.files.nodes[].path],
  body: ($pr.body // "" |
    sub("<!-- auto-generated comment: release notes by coderabbit.ai -->.*<!-- end of auto-generated comment: release notes by coderabbit.ai -->"; ""; "mg") |
    sub("<!-- walkthrough_start -->.*<!-- walkthrough_end -->"; ""; "mg")),
  reviews: $reviews,
  threads: $threads,
  stats: {
    human_inline_comments: ([$threads[].comments[] | select(.is_bot | not)] | length),
    human_opened_threads: ([$threads[] | select(.opened_by_bot | not)] | length),
    cr_threads_with_human_reply: ([$threads[] | select(.cr_with_human_reply)] | length),
    substantive_reviews: ($reviews | length)
  }
}'

fetched=0 skipped=0
for n in "${numbers[@]}"; do
  out="$CACHE/pr-$n.json"
  if [[ -s "$out" && "$FORCE" -eq 0 ]]; then
    skipped=$((skipped + 1)); continue
  fi
  raw=$(gh api graphql -f query="$QUERY" -F owner="$OWNER" -F name="$NAME" -F number="$n")
  # Connections are capped (files:100, reviews:50, threads:100, comments:50); warn loudly
  # when a PR exceeds them so incomplete evidence never passes silently into distillation.
  if jq -e '[.data.repository.pullRequest
             | (.files.pageInfo.hasNextPage, .reviews.pageInfo.hasNextPage,
                .reviewThreads.pageInfo.hasNextPage,
                (.reviewThreads.nodes[].comments.pageInfo.hasNextPage))] | any' \
       <<<"$raw" >/dev/null; then
    echo "  WARNING: pr-$n exceeds a connection limit — evidence truncated; review manually" >&2
  fi
  jq "$JQ_TRANSFORM" <<<"$raw" > "$out.tmp" && mv "$out.tmp" "$out"
  fetched=$((fetched + 1))
  echo "  pr-$n cached ($fetched fetched)" >&2
done

# Rebuild summary.tsv from the whole cache (cheap, keeps it consistent).
{
  printf "number\tmerged_at\thuman_inline\thuman_threads\tcr_dismissal_threads\treviews\tchanged_files\n"
  for f in "$CACHE"/pr-*.json; do
    [[ -e "$f" ]] || continue
    jq -r '[.number, .merged_at, .stats.human_inline_comments, .stats.human_opened_threads,
            .stats.cr_threads_with_human_reply, .stats.substantive_reviews, .size.changed_files] | @tsv' "$f"
  done | sort -t$'\t' -k2,2r
} > "$CACHE/summary.tsv"

echo "done: fetched=$fetched skipped=$skipped cache=$(ls "$CACHE"/pr-*.json 2>/dev/null | wc -l) PRs" >&2
