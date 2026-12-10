---
tag: eval-scenarios
author: jay-flowers
category: pattern
created_at: 2026-12-09T17:25:10Z
identity: eval-scenarios-20261209T172510-jay-flowers
tier: draft
as_of: "eval-infra@d8d00ebbffe416f4bb61ec94bdb16bfe0c0bff21"
---

An eval variant profile's per-agent overrides bind only to agents the scenario workdir actually resolves — validating the profile JSON, the wiring, and the recording producer proves nothing about binding. Ship a binding assertion with the scenario: after the server starts, the override's target must appear in the resolved agent inventory (the record_agents recording already fetches that list), or the workdir must be given the council the overrides expect. A stub-dispatch fixture that runs a single default-agent session leaves persona-scoped overrides (disable, temperature) as silent no-ops, and the variant silently runs unweakened — the comparison then shows no delta with nothing surfacing the failure. Observed in eval-infra PR #33 (.eval/profiles/weakened-no-spec-review.json targets divisor-guard; the shipped fixtures spawn no divisor agents), extending learning eval-scenarios-20261207T195011-jay-flowers, which covers the recording half of the same blind spot.
