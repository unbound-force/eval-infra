---
tag: eval-infra
author: jay-flowers
category: gotcha
created_at: 2026-12-09T17:25:05Z
identity: eval-infra-20261209T172505-jay-flowers
tier: draft
as_of: "eval-infra@d8d00ebbffe416f4bb61ec94bdb16bfe0c0bff21"
---

In stubbed review-eval scenarios, agent-scoped config overrides (OPENCODE_CONFIG_CONTENT agent.<name>.* keys) are inert unless the scenario workdir both defines and spawns those agents: a fixture that replaces the review council with a single default-agent session calling a recording stub gives agent keys nothing to bind to, and record_agents then records zero agents — the signature of an unbound variant. To make a weakened-variant comparison demonstrable and controlled: bind the override to the session that actually executes (override the review command's prompt to omit a named check, per the spec-037 T041 mechanism) or ship real agent definitions the overrides can reach; repeat every shared config key (model, plugins) in each profile, since a profile's config_override is the whole injected server config, not a delta over a common base; and fail the variant when record_agents matches zero agents, so a silently-unweakened run cannot masquerade as the experimental control (the blind spot recorded in learning eval-scenarios-20261207T195011).
