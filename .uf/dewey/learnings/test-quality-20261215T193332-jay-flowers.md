---
tag: test-quality
author: jay-flowers
category: pattern
created_at: 2026-12-15T19:33:32Z
identity: test-quality-20261215T193332-jay-flowers
tier: draft
as_of: "eval-infra@c4feaec75854ddf97ea90db2b4cee637c843e213"
---

When a rendering change adds or reorders table columns, extend the end-to-end render assertion to cover every column the change touched — a pre-change row-prefix assertion survives both the change and a later column swap. In eval-infra's seeded score table, swapping expected_blocking_recall and blocking_recall between the "Blocking recall" and "Blocking, all defects" columns passes the whole suite: the golden tests pin aggregate values in scores.json, not the markdown mapping, and the only seeded-row render assertion (toContain("| baseline | 3 | 80% |")) stops before the changed columns. Pin the full changed prefix with already-golden values (e.g. "| baseline | 3 | 80% | 89% | 60% | 80% |") plus the header and legend, matching the full-row pins the fix-loop table already has in loop.test.ts.
