---
tag: data-model
author: jay-flowers
category: pattern
created_at: 2026-12-10T15:44:57Z
identity: data-model-20261210T154457-jay-flowers
tier: draft
as_of: "unbound-force/eval-infra@614c30c9cfa9b6da059d5c29f90b2be370b1051c"
---

Provenance fields must be threaded to the layer where they are acted on, not just recorded at the producing layer. In eval-infra PR #33, run.json gained `profile_path` (the resolved profile backing each run), but RunInput/RunScore never carried it, so scores.json dropped it and the pooled-baseline Comparison recorded each baseline with only produced_at and git_sha — leaving profile_path write-only. A pooled comparison flagged by variant name alone cannot surface, in the report where regression flags are read, that the pool mixes runs from different profile files (edited profile between eras, or --profiles-dir switch); git_sha pins profile content only while profiles live in the committed tree. Rule: when adding a provenance field, extend the data model of every artifact the decisions are read from — a recorded-but-never-read field is audit theater.
