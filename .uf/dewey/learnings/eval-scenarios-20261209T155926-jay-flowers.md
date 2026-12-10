---
tag: eval-scenarios
author: jay-flowers
category: gotcha
created_at: 2026-12-09T15:59:26Z
identity: eval-scenarios-20261209T155926-jay-flowers
tier: draft
as_of: "eval-infra@8fca644ac6637c926e12a69180dea734d1d11395"
---

An eval variant profile only changes what actually runs. Before shipping a variant that weakens or re-parameterizes named agents, trace the agent name to a session the scenario actually spawns: a profile whose config_override targets divisor-* agents is inert against a fixture whose review command runs as the default agent with a stub replacing council dispatch. And because each profile's config_override wholly replaces the server config (no merge with the baseline profile), a variant that omits the baseline's model/plugin keys changes variables it did not intend to change — every hit-rate delta the pooled-baseline comparison flags is then confounded by the model difference. Fix by binding overrides to the agent that executes (or giving the fixture a council the overrides can reach) and repeating the shared keys in every variant.
