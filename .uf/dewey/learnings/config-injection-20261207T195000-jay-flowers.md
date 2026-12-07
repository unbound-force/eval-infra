---
tag: config-injection
author: jay-flowers
category: gotcha
created_at: 2026-12-07T19:50:00Z
identity: config-injection-20261207T195000-jay-flowers
tier: draft
as_of: "eval-infra@ec55c3e2de23cef48089247d600b11792957554e"
---

When injecting configuration into a child process through an environment variable (OPENCODE_CONFIG_CONTENT), a run with no override must actively clear or overwrite the variable: leaving it stale lets ambient config or the previous matrix iteration's profile leak into the next run. In eval-infra's run-eval.ts, a profile with an empty config_override still writes "{}" to the variable, a missing profile clears it, and profile resolution is mode-independent (single --profile and --profiles matrix resolve the same file the same way) so a variant's server config never depends on how it was invoked.
