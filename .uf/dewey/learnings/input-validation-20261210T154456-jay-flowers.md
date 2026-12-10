---
tag: input-validation
author: jay-flowers
category: gotcha
created_at: 2026-12-10T15:44:56Z
identity: input-validation-20261210T154456-jay-flowers
tier: draft
as_of: "unbound-force/eval-infra@614c30c9cfa9b6da059d5c29f90b2be370b1051c"
---

When deep-validating untyped JSON at a module boundary (e.g. loading a persisted report for pooling/comparison), derive the validation checklist from the consumer's full dereference surface, not from one collection's fields. In eval-infra's readBaselines, the fix cycle validated `variants[]` entries but not `runs[]` entries — yet tally()/pool() dereference five run-level fields (variant, scenario, validity, false_block, hits). A validated subset of the read surface produces asymmetric failure modes: a null runs entry still crashes with a bare TypeError ("reading 'variant' of null"), and a malformed entry silently drops from the pool or is scored as a zero-hit run, skewing pooled statistics with no diagnostic. Review tactic: grep the consumer function's property accesses on the parsed type and diff that against the boundary check.
