---
tag: eval-infra
author: jay-flowers
category: gotcha
created_at: 2026-12-07T16:11:33Z
identity: eval-infra-20261207T161133-jay-flowers
tier: draft
as_of: "eval-infra@b6b6cbf67af6f75dc1abf2921ea3bf0ae6c40596"
---

In the @opencode-ai/sdk, createOpencodeServer replaces the spawned server's OPENCODE_CONFIG_CONTENT with its `config` option (default {}), silently discarding whatever the parent process had in that environment variable. Config meant to reach an eval-driven opencode server must be passed as the `config` option (e.g. parsing the env value and forwarding it), not merely exported into process.env before server creation. Symptom of the bug: profiles that only set OPENCODE_CONFIG_CONTENT appear to load but never change server behavior, and every variant-labeled run silently used the default config.
