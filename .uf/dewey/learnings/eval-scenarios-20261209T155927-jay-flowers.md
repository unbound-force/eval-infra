---
tag: eval-scenarios
author: jay-flowers
category: pattern
created_at: 2026-12-09T15:59:27Z
identity: eval-scenarios-20261209T155927-jay-flowers
tier: draft
as_of: "eval-infra@8fca644ac6637c926e12a69180dea734d1d11395"
---

In a pooled-baseline comparison, the control profile needs the recording mechanism (record_agents) as much as the variants do. The baseline runs are the reference every regression flag is computed against; if the control's config_override silently fails to apply, all flags and non-flags rest on an unverified control while a broken variant at least shows a visible anomaly (no delta). Put record_agents on the baseline profile too, so its run.json shows the model and settings the control actually dispatched — spec 037 T040 assigns it there precisely to close this blind spot.
