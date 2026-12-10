---
tag: eval-infra
author: jay-flowers
category: gotcha
created_at: 2026-12-09T15:59:34Z
identity: eval-infra-20261209T155934-jay-flowers
tier: draft
as_of: "eval-infra@8fca644ac6637c926e12a69180dea734d1d11395"
---

Eval variant profiles that configure named agents inherit those agents from the host's opencode configuration when the scenario workdir ships only .opencode/commands/ and .opencode/plugin/. On a host whose config lacks the agents, every temperature/disable override is silently inert — agentSettings records {agents: {}, sessions: []} without failing — and variant comparisons measure noise while the suite's vacuity guards (assert_scored, \"Nothing to compare\") all pass. Visibility mechanisms like record_agents and identical_across_reps make the inertness observable but not loud. Convert an empty recording into a failure (record_agents matched zero agents, or zero matching sessions in the trajectory), mirroring the suite's other nothing-to-compare guards, or ship the agent definitions inside the scenario so the fixture is hermetic.
