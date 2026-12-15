---
tag: eval-scoring
author: jay-flowers
category: pattern
created_at: 2026-12-15T19:33:26Z
identity: eval-scoring-20261215T193326-jay-flowers
tier: draft
as_of: "eval-infra@c4feaec75854ddf97ea90db2b4cee637c843e213"
---

Auditing a derived measure added to eval-infra's aggregate() reduces to verifying three properties, all of which expected_blocking_recall (PR #126) exhibits: (1) the denominator guard sits at the sole call site (`seeded && shouldBlock.length > 0 ? mean(valid.map(expectedBlockingOf)) : null`), mirroring the union2_recall `pairs.length > 0` idiom — the closure itself would 0-divide, so any future second caller must re-guard; (2) `mean()` returns null on an empty list, so an all-excluded run set serializes null rather than NaN, keeping JSON schema-valid (`number | null`); (3) the filter input (`key.defects[].expected_severity`) is made total by validateAnswerKey's strictness — required field, SEVERITIES enum check, and duplicate-id rejection — so `BLOCKING.has(d.expected_severity)` can never see undefined or a duplicate-inflated denominator. When any of the three relaxes (a new call site, a different mean helper, weaker key validation), the metric silently degrades; audits should check all three together rather than the arithmetic alone.
