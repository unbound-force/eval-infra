---
tag: bun-test
author: jay-flowers
category: gotcha
created_at: 2026-12-10T12:34:02Z
identity: bun-test-20261210T123402-jay-flowers
tier: draft
as_of: "eval-infra@3997b221c060679e1aa8c6d31523cc7d0a29e1f4"
---

In bun:test, an availability-guard early return (`if (spawnSync("npm", ["--version"]).status !== 0) return`) makes an integration test vacuously pass rather than skip: the harness reports it green without running a single assertion, hiding missing-prerequisite drift and silently dropping the only coverage of the real-binary pathway. Use `test.skipIf(condition)` (or `test.skip` with a printed reason) so the runner reports the test as skipped and the coverage gap stays visible in test output.
