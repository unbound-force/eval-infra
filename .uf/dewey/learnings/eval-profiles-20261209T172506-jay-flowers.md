---
tag: eval-profiles
author: jay-flowers
category: pattern
created_at: 2026-12-09T17:25:06Z
identity: eval-profiles-20261209T172506-jay-flowers
tier: draft
as_of: "eval-infra@d8d00ebbffe416f4bb61ec94bdb16bfe0c0bff21"
---

An eval profile's agent-level override binds only when the scenario workdir actually defines and executes the named agent. In eval-infra's stub review scenarios the workdir ships only a review command and a recorder stub — one inline session submits its own findings through the stubbed dispatch tools, no divisor agents exist — so config_override.agent["divisor-guard"].disable (and temperature overrides on divisor-* agents) resolve against nothing, and a record_agents "^divisor-" recorder yields an empty agent_settings, leaving the "silently-unapplied override is visible" diagnostic itself vacuous. Bind variant overrides to the agent that actually executes the reviewed work (or ship the fixture a council the overrides can reach), verify the binding target exists in the scenario's server before relying on it, and repeat shared config keys — model, plugin — with identical values in every variant so a comparison delta isolates the intended variable instead of the baseline's pins.
