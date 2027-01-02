---
tag: eval-driver-v2
author: jay-flowers
category: gotcha
created_at: 2027-01-02T02:30:07Z
identity: eval-driver-v2-20270102T023007-jay-flowers
tier: draft
as_of: "eval-infra@830e42e560670371f3f52f18e6260f90733c8f58"
---

A driver test that stubs OpencodeDriver's serverFactory and asserts on the constructed options still depends on the environment: start() probes `opencode --version` on PATH before it calls the factory (DRV-FR-001), so on a machine with opencode installed the probe succeeds and the stub's sentinel throws, while a CI runner without the binary fails the assertion with the probe's error instead. Local `bun test` green therefore proves nothing about these tests in CI. The hermetic fix is the pattern opencode-driver.test.ts already uses: write a fake `opencode` into a temp dir, chmod 0o755, and wrap the start() call in withEnv({ PATH: `<dir>:${process.env.PATH}` }) so the probe resolves the fake. Reproduce CI locally with `PATH=/usr/bin:/bin bun test __tests__/<file>` before pushing.
