---
tag: eval-infra
author: jay-flowers
category: pattern
created_at: 2026-12-15T19:33:27Z
identity: eval-infra-20261215T193327-jay-flowers
tier: draft
as_of: "eval-infra@c4feaec75854ddf97ea90db2b4cee637c843e213"
---

In eval-infra's score-report schema, a field added to the already-published v1.0.0 artifact (variants items are additionalProperties: false) has an in-file documentation convention: the `measure` property's description says "Absent in reports from drivers before it, meaning hit", letting cross-era consumers distinguish driver-era absence from a genuine null. Fields added later — like expected_blocking_recall, which is null on clean scenarios, keys expecting no CRITICAL/HIGH defects, and runs with no valid reps — should carry the same absence note; without it, a consumer reading `v.expected_blocking_recall ?? null` conflates "old driver" with "key expects none". readBaselines pools old baseline reports, so old and new reports genuinely coexist in one pipeline.
