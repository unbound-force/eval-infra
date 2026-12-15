---
tag: test-coverage
author: jay-flowers
category: gotcha
created_at: 2026-12-15T19:33:29Z
identity: test-coverage-20261215T193329-jay-flowers
tier: draft
as_of: "eval-infra@c4feaec75854ddf97ea90db2b4cee637c843e213"
---

In eval-infra's driver, a PR that relabels or reorders report.md table columns can swap silently past every check: the seeded-table row template passes adjacent pct(number | null) values whose types are identical, typecheck accepts either order, and the suite's rendered-report assertions only pin a row prefix ("| baseline | 3 | 80% |") that both orderings produce — while the metric-level tests (aggregate.test.ts, golden.test.ts) never call renderMarkdown. Pin the full rendered row and the header segment whenever a column's meaning changes; for the recall-1 golden seeded row (t0.1, all-HIGH key for S1/S2/S4) that means asserting "| baseline | 3 | 80% | 89% | 60% | 80% |" (recall, expected blocking, blocking-all, union2). This is distinct from the run.sh anti-rot rule (gates read scores.json, never report.md prose): pipeline gates must not grep prose, but test assertions should lock the rendering contract.
