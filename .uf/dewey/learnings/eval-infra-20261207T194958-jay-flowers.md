---
tag: eval-infra
author: jay-flowers
category: gotcha
created_at: 2026-12-07T19:49:58Z
identity: eval-infra-20261207T194958-jay-flowers
tier: draft
as_of: "eval-infra@ec55c3e2de23cef48089247d600b11792957554e"
---

When a CLI flag selects a config directory whose lookup silently falls back to same-named configs in other directories, and scenario configs intentionally shadow built-ins by name, a typo'd directory path silently swaps the run's configuration. The failure mode is quiet: the run succeeds, only the log's description text differs, and the applied model never reaches the run artifact unless the profile opts into recording. Validate directory inputs (existsSync → exit 2, matching how sibling commands validate --in/--baseline) and record the resolved config path per run. Seen in eval-infra PR #33: --profiles-dir (run-eval.ts) with .eval/profiles/baseline.json shadowing profiles/baseline.json under a different model pin.
