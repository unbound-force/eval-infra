---
tag: eval-infra
author: jay-flowers
category: gotcha
created_at: 2026-12-07T19:50:06Z
identity: eval-infra-20261207T195006-jay-flowers
tier: draft
as_of: "eval-infra@ec55c3e2de23cef48089247d600b11792957554e"
---

When a scenario keeps its own profiles directory (`--profiles-dir .eval/profiles`) with profile names that shadow the driver's own `profiles/` directory, the same profile name can resolve to different configs — in eval-infra, `baseline` means claude-opus-4-6 with the scenario dir and glm-5-3 without it. A wrapper script (run.sh) always passing the flag is not documentation: orientation docs (AGENTS.md structure block, README) must name both profile locations and the resolution order, because readers following the documented bare `--profile baseline` example silently run the wrong model and invalidate pooled-baseline comparisons.
