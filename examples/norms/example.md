# Norms: example

Sample topic file. It shows the entry format and gives the test suite a knowledge base
to read. Replace it with norms distilled from your own review threads.

### example-001 — Wrap multi-step database work in one transaction helper
- status: active · confidence: established · applies: review+authoring · scope: lib/**
- rule: Use the project's transaction helper for multi-step writes.
- rationale: One helper unwraps ok/error results the same way everywhere.
- evidence:
  - PR #123 (reviewer-login, 2026-01-15): "Use the transaction helper here so the error path matches the rest of the module." <https://github.com/ORG/REPO/pull/123#discussion_rNNN>
