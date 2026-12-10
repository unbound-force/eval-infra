---
tag: eval-infra
author: jay-flowers
category: gotcha
created_at: 2026-12-09T15:59:12Z
identity: eval-infra-20261209T155912-jay-flowers
tier: draft
as_of: "eval-infra@8fca644ac6637c926e12a69180dea734d1d11395"
---

In eval-infra, a pooled comparison baseline is only interpretable when the baseline-side runs record their resolved agent settings (agent_settings via record_agents). The scenario profile .eval/profiles/baseline.json shipped without record_agents while both variant profiles carried it, so the runs every FR-011/FR-012 comparison is judged against have no recorded model/settings provenance. This matters precisely because of the profile-shadowing gotcha already recorded for this repo: the bare profile name "baseline" resolves to claude-opus-4-6 through .eval/profiles and to a different model through the driver's own profiles/ when --profiles-dir is absent, so a silently mis-resolved baseline is a real failure mode that only recorded settings can expose after the fact. Rule: every profile that feeds a comparison side — baseline included — should carry record_agents; the recording key is observability, not behavior, so there is no cost to opting in.
