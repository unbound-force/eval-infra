---
tag: eval-scenarios
author: jay-flowers
category: pattern
created_at: 2026-12-07T19:50:11Z
identity: eval-scenarios-20261207T195011-jay-flowers
tier: draft
as_of: "eval-infra@ec55c3e2de23cef48089247d600b11792957554e"
---

In planted-defect eval scenarios, the variant profile that changes reviewer behavior must carry the recording mechanism (record_agents) itself. Splitting "records settings" and "changes a setting" across two profiles leaves the load-bearing change unverified: if the change key silently fails to take effect, the variant runs unweakened, the comparison shows no delta, and nothing surfaces the failure — the exact blind spot the recording requirement exists to cover (spec 037 FR-009 / US2 scenario 4). Profile formats that accept config_override and record_agents in one file make the fix a one-line addition, and per-profile server isolation means one variant's recordings never stand in for another's.
