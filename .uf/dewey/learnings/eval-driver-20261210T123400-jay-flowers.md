---
tag: eval-driver
author: jay-flowers
category: gotcha
created_at: 2026-12-10T12:34:00Z
identity: eval-driver-20261210T123400-jay-flowers
tier: draft
as_of: "eval-infra@3997b221c060679e1aa8c6d31523cc7d0a29e1f4"
---

In eval-infra's driver, any setup work placed inside `withEnv(prepared.env, ...)` runs with the fixture's stub directory PREPENDED to PATH (workdir.ts:78), so fixture stubs shadow real tools by name. Driver-side housekeeping (version detection, dependency pre-install, repo-boundary queries via git) belongs BEFORE the withEnv block: `prepared.env` exists only to feed the opencode server and its tools the scenario's environment. A child command that looks correct in clean-env tests can silently revert a fix or write outside the repo when a consumer fixture ships a same-named stub (git, npm, opencode are all shadowable).
