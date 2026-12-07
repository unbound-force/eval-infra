---
tag: opencode
author: jay-flowers
category: gotcha
created_at: 2026-12-07T19:03:35Z
identity: opencode-20261207T190335-jay-flowers
tier: draft
as_of: "eval-infra@af54ce2acbc54624d221c6e886d2ebd6a704fd42"
---

@opencode-ai/sdk's server bootstrap starts `opencode serve` with OPENCODE_CONFIG_CONTENT set to "{}", clobbering any caller-provided value of that env var — config injection through it silently no-ops (eval-infra's applyProfile has been inert for this reason). Provider configuration for SDK-driven evals must be written to the global config file (~/.config/opencode/opencode.json), with the API key delivered as an {env:VAR} reference resolved from the run step's environment.
