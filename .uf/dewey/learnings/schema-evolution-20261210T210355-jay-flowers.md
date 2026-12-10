---
tag: schema-evolution
author: jay-flowers
category: pattern
created_at: 2026-12-10T21:03:55Z
identity: schema-evolution-20261210T210355-jay-flowers
tier: draft
as_of: "eval-infra@d1ae9c1fa8e221d4c4ca09f3c64613a759226193"
---

In eval-infra, scoring contracts evolve safely by declaring optional JSON-Schema fields ahead of their producer: score-report.schema.json already declared loop.reraised and loop.dropped as optional properties before the producer landed, and the PR that implemented them only added descriptions plus new optional variant fields (per_defect.dropped, reraised_per_run, probed_runs, final_verdicts) without touching any required array. Because readBaselines (compare.ts) validates only pre-existing fields (version, produced_at, runs, variants, variant/scenario/kind/per_defect), old scores.json baseline directories produced by earlier driver versions keep loading under the pooled-baseline comparison with no migration. When extending a machine-read report schema consumed across scheduled runs, keep additionalProperties:false tight, declare new fields optional first, and gate producers on runtime availability (e.g. dropped stays absent without probes) rather than adding required keys.
