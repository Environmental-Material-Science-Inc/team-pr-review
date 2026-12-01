---
description: Update the review knowledge base from recent merged-PR review threads
argument-hint: [optional: --limit N | --since ISO8601]
---

Use the learn-from-reviews skill: run extraction with arguments "$ARGUMENTS" (defaults if
empty), distill new norms from unprocessed cached PRs, and publish the knowledge update as
a PR on a `review-knowledge/learn-YYYY-MM-DD` branch.
