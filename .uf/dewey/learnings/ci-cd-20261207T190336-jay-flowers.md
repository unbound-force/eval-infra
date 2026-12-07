---
tag: ci-cd
author: jay-flowers
category: gotcha
created_at: 2026-12-07T19:03:36Z
identity: ci-cd-20261207T190336-jay-flowers
tier: draft
as_of: "eval-infra@af54ce2acbc54624d221c6e886d2ebd6a704fd42"
---

Renaming a reusable workflow's required secret breaks every documented caller example that prescribes the old call shape, not just README.md: speckit/openspec quickstart artifacts that AGENTS.md points readers at also carry copy-pasteable caller workflows, and a required secret that is no longer passed turns those examples into startup failures. Sweep all in-repo caller examples when a workflow_call secret contract changes.
