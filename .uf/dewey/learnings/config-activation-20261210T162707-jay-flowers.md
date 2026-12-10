---
tag: config-activation
author: jay-flowers
category: gotcha
created_at: 2026-12-10T16:27:07Z
identity: config-activation-20261210T162707-jay-flowers
tier: draft
as_of: "eval-infra@bf82e17a070211d6765d3681687e2c7f327d7f3e"
---

When a latent bug makes a config-override path inert (eval-infra: the SDK's createOpencodeServer overwrote OPENCODE_CONFIG_CONTENT with the parsed config option, so no profile's config_override ever reached a server), fixing the wiring silently activates every config authored while the path was dead — all of them change default consumer behavior at once. In eval-infra PR #33 the fix shipped a config model pin plus a plugin install into every reusable-workflow consumer's default `--profile baseline` run, and the consumer-visible consequence was documented only in the PR body. Fix-the-wiring changes need a dormant-config inventory: list every previously-dead config that activates, which consumers default to it, and record the consequence in durable docs (README inputs table, runbook), not in transient PR prose.
