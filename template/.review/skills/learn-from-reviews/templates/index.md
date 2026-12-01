# Review knowledge index

Router for the team review knowledge base. A reviewing agent always loads this file plus
`do-not-flag.md`, `machine-enforced.md`, and `voice.md`, then loads only the topic files
below whose globs match paths in the diff under review. Maintained by the `learn-from-reviews` skill;
edits arrive as PRs the team approves.

<!-- BOOTSTRAP: adapt topic names and globs to this repo's stack (these are examples for
     a generic web app), then delete this comment. Topics should follow the shape of the
     team's review conversations, not the directory tree. -->

## Topic routing (glob → file)

| Diff paths matching | Load |
|---|---|
| `src/**` or `lib/**` (core language norms) | `norms/language.md` |
| Persistence/query/migration paths | `norms/data.md` |
| Web/UI layer paths | `norms/web.md` |
| `test/**` / `spec/**` — or any diff adding logic WITHOUT accompanying tests | `norms/testing.md` |
| Business-logic/domain paths | `norms/domain.md` |
| Always (PR shape: title, body, scope, tickets) | `norms/process.md` |

When in doubt, load the topic file — a few KB beats a missed norm.

## Norm directory

One line per active norm. Full entries live in the topic files. `candidates.md` holds
single-evidence anecdotes and is NOT loaded during review.

_(none yet — populated by the `learn-from-reviews` skill)_
