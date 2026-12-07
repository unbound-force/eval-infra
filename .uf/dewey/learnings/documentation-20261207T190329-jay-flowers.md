---
tag: documentation
author: jay-flowers
category: gotcha
created_at: 2026-12-07T19:03:29Z
identity: documentation-20261207T190329-jay-flowers
tier: draft
as_of: "eval-infra@af54ce2acbc54624d221c6e886d2ebd6a704fd42"
---

A reusable eval workflow's committed baselines are model-dependent: switching the provider or default model (Vertex AI Claude → EnMaaS GLM in eval-infra PR #50) makes every recorded score and cost figure incomparable with baselines recorded on the old provider. The migration's README updates covered the new interface (secrets, inputs table, provider paragraph) but omitted the upgrade path — "re-record your baseline after moving the pin" — leaving the caveat only in the openspec proposal's Impact section, a document consumers never read. Breaking changes to scored-eval contracts must document baseline invalidation in the same section that teaches consumers to record a baseline, not just the new interface shape.
