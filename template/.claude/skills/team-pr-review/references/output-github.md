# Posting a review to GitHub

Post exactly ONE review per run, containing all inline comments, via:

```bash
gh api repos/{owner}/{repo}/pulls/{number}/reviews \
  --method POST \
  --input review.json
```

Write `review.json` with the Write tool first — `--input` needs a real file, and shell
redirects (`cat > …`, heredocs) are not in the CI allowlist.

If the Write tool is unavailable, fall back to a body-only review, which needs no file:

```bash
gh api repos/{owner}/{repo}/pulls/{number}/reviews \
  --method POST \
  -f commit_id="$HEAD_SHA" \
  -f event=COMMENT \
  -f body='<summary + every finding, each prefixed file:line>'
```

Inline comments cannot be sent as form fields, so anchor each finding with an explicit
`file:line` in the body instead. If `create_inline_comment` is available you may use it
for the diff-anchorable findings (the runner posts them as a buffered batch when the job
ends) and keep the rest in the body — but that path is two separate writes, not the
atomic single review above, and a failure between them leaves a partial review.

`review.json` shape:

```json
{
  "commit_id": "<head SHA of the PR>",
  "event": "COMMENT",
  "body": "<one verdict sentence + anything not diff-anchorable>",
  "comments": [
    {
      "path": "lib/foo/bar.ex",
      "line": 42,
      "side": "RIGHT",
      "body": "🔴 <finding> (norm ecto-007)"
    }
  ]
}
```

Rules:

- `event` is always `COMMENT`. Never `REQUEST_CHANGES` (a bot must not block merges) and
  never `APPROVE` (approval is a human act).
- `commit_id` = the PR head SHA (`gh pr view N --json headRefOid -q .headRefOid`).
- `line`/`side`: line numbers refer to the file AFTER the change (`side: "RIGHT"`). For a
  comment on deleted lines use `side: "LEFT"` with the old line number. For a multi-line
  range add `start_line` + `start_side`.
- A comment must anchor to a line that appears in the diff. If a finding isn't
  diff-anchorable (e.g. "this PR is missing a migration"), put it in the review `body`
  instead of `comments`.
- If the API rejects a comment position (422), move that finding into the review `body`
  with a `file:line` reference rather than retrying positions blindly.
- Before posting, check for an existing review authored by you on this PR
  (`gh api repos/{owner}/{repo}/pulls/{number}/reviews` and look at `user.login`). If one
  exists, this is a re-review: diff from the commit that review targeted (its
  `commit_id`; in CI the prompt names it) to the head, include only NEW findings, and
  open with "Re-review:". If there is nothing new, the body is exactly
  `Re-review: no new findings.`
- The review body never includes diff summaries, walkthrough tables, generated release
  notes, or an account of what you checked. With no findings it is the one-line clean
  verdict from `severity-and-noise.md`.
