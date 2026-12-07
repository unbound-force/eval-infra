---
tag: opencode-sdk
author: jay-flowers
category: gotcha
created_at: 2026-12-07T16:11:14Z
identity: opencode-sdk-20261207T161114-jay-flowers
tier: draft
as_of: "eval-infra@b6b6cbf67af6f75dc1abf2921ea3bf0ae6c40596"
---

The @opencode-ai/sdk createOpencodeServer sets the spawned server's OPENCODE_CONFIG_CONTENT from its `config` option (default {}), discarding whatever the parent environment held — so config injected by exporting OPENCODE_CONFIG_CONTENT never reaches the server unless it is also passed as the `config` option (verified in eval-infra PR #33: no profile's config_override ever took effect until the driver passed inlineConfig(env.OPENCODE_CONFIG_CONTENT) as `config`). When wiring such a previously-dead channel live, re-audit every code path that sets, or fails to clear, the variable: paths that silently relied on the variable being inert (name-based profile skips like run-eval's `--profile baseline`, missing-profile fallbacks, ambient developer shells) become effective configuration the moment the channel goes live.
