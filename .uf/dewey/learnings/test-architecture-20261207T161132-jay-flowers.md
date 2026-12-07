---
tag: test-architecture
author: jay-flowers
category: pattern
created_at: 2026-12-07T16:11:32Z
identity: test-architecture-20261207T161132-jay-flowers
tier: draft
as_of: "eval-infra@b6b6cbf67af6f75dc1abf2921ea3bf0ae6c40596"
---

Extract-and-test leaves the wiring unguarded. eval-infra PR #33 unit-tested its new pure modules (compare.ts, profiles.ts) to worked-value depth, but placed the FR-009 agent-settings recording and the profile-loading flow in run-eval.ts — the orchestration file no test imports — and shipped no profile carrying record_agents, so CI stayed green while the feature's only verification was a manual smoke run. When new behavior is reachable only through integration wiring, ship a contract test in the same change (a round-trip through the persisted artifact, e.g. run.json agent_settings) or a fixture/config that lets CI reach the path; extraction of the pure parts alone does not cover the seam.
