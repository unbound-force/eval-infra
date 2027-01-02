---
tag: eval-driver-v2
author: jay-flowers
category: context
created_at: 2027-01-02T02:17:00Z
identity: eval-driver-v2-20270102T021700-jay-flowers
tier: draft
as_of: "eval-infra@facb22b3f047738af5b116c6851ecb6b68bed8d9"
evidence:
  - "driver/opencode-driver.ts"
  - "driver/trajectory.ts"
  - ".github/workflows/ci.yml"
---

The opencode-v2-driver code review (branch opsx/opencode-v2-driver, eval-infra#172) returned 20 findings in iteration 1; twelve were applied through a delegated fix pass — env-var indirection plus quoting plus fail-closed semver validation for the reusable workflow's opencode-version input, a >64 KiB fake-binary test for the live output buffer, body-prefix escaping in both checkedFetch throw sites, a 64 KiB cap on the v2 event feeder's partial-line buffer, try/catch around the readiness URL parse, loopback port-mismatch and IPv6 contract tests, void-route and SSE non-2xx regressions, chunk-split redaction tests, a dropped-byte count in the truncation marker, the README inputs table, and a smoke-probe assertion closing the silent-skip hole — and eight were overridden as reviewer-deferred or dont-act hygiene. Iteration 2 approved with eight advisories that form the PR backlog: the shared mutable dirs array coupling v1/v2 lifecycle tests (test isolation), P0 contract gaps in trajectory normalization edge cases (null/malformed messages, tool parts without state.content), timing-sensitive real-server lifecycle tests without a gated-skip, stop-loop duplication between driver and judge, an unused legacy client field, import-group ordering, and untracked blog/tutorial opportunities.
