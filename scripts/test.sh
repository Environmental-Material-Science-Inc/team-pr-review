#!/usr/bin/env bash
#
# Runs both test suites against template/. The skill tests read a knowledge base at
# template/.claude/review-knowledge/norms/, which the template does not ship (each repo
# learns its own), so this installs the example norms for the run and removes them after.
set -euo pipefail

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
kb="$root/template/.claude/review-knowledge"

if [ -e "$kb" ]; then
  echo "refusing to run: $kb already exists" >&2
  exit 1
fi
trap 'rm -rf "$kb"' EXIT
mkdir -p "$kb/norms"
cp "$root"/examples/norms/*.md "$kb/norms/"

cd "$root/template"
.github/scripts/test/run-tests.sh
node --test '.claude/skills/{team-pr-review,learn-from-reviews}/scripts/*.test.mjs'
