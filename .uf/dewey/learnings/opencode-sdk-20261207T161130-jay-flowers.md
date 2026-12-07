---
tag: opencode-sdk
author: jay-flowers
category: gotcha
created_at: 2026-12-07T16:11:30Z
identity: opencode-sdk-20261207T161130-jay-flowers
tier: draft
as_of: "eval-infra@b6b6cbf67af6f75dc1abf2921ea3bf0ae6c40596"
---

In @opencode-ai/sdk, createOpencodeServer's `config` option (default {}) replaces whatever the environment's OPENCODE_CONFIG_CONTENT held — a driver that applies config profiles by setting that env var silently loses every override unless it also forwards the parsed value as the `config` option. The failure is completely silent: the server starts healthy on default settings and runs complete normally (observed in eval-infra: no profile override had ever reached the server until the driver began passing inlineConfig(OPENCODE_CONFIG_CONTENT) as the config option). Detect it by recording the resolved per-agent settings (temperature, model) per run and comparing digests across reps.
