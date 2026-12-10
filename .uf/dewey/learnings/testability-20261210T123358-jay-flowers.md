---
tag: testability
author: jay-flowers
category: gotcha
created_at: 2026-12-10T12:33:58Z
identity: testability-20261210T123358-jay-flowers
tier: draft
as_of: "eval-infra@3997b221c060679e1aa8c6d31523cc7d0a29e1f4"
---

When a module introduces an injectable command-runner seam for tests, audit that every subprocess call routes through it. Helper functions that call spawnSync directly (e.g. a gitToplevel inside a config-directory scanner) create hidden I/O the tests can only cover with real subprocess state, cannot simulate tool-missing or stubbed-tool cases, and — when the code runs inside an env-overriding window such as a withEnv(prepared.env) with PATH prepended fixture stubs — let driver-internal calls hit (and contaminate) fixtures' shadow binaries and stub logs. Review signal: a module exporting a Runner type while any helper still imports node:child_process directly.
