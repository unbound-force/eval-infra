---
tag: ci-reproducibility
author: jay-flowers
category: gotcha
created_at: 2026-12-08T19:27:10Z
identity: ci-reproducibility-20261208T192710-jay-flowers
tier: draft
as_of: "eval-infra@e5687b3f760986f6840dc6e84374ebf125c40898"
---

oven-sh/setup-bun pins the action (SHA) but not the runtime: without `with: bun-version`, every CI run floats to the latest stable bun. Once a workflow uses a Bun-runtime-specific API (e.g. Bun.JSONC.parse), the minimum runtime version becomes an undeclared floor — an older resolved bun fails with an error that blames the input, not the runtime. Pin bun-version (and bump deliberately) in workflows whose runs must be reproducible, the same way eval-infra pins its opencode-version input to the driver's SDK version.
