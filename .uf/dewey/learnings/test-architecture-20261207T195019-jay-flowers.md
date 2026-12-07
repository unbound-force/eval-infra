---
tag: test-architecture
author: jay-flowers
category: pattern
created_at: 2026-12-07T19:50:19Z
identity: test-architecture-20261207T195019-jay-flowers
tier: draft
as_of: "eval-infra@ec55c3e2de23cef48089247d600b11792957554e"
---

Networked-driver seams enable contract tests without servers: export the orchestration function behind an `import.meta.main` guard, add a factory parameter (driverFactory on executeFixture, serverFactory on OpencodeDriver) that tests override with a stub double, and assert the production wiring end-to-end — env var to server options (inline-config.test.ts captures what start() constructed via a factory that records and throws a sentinel) and run.json writes (agent-settings-roundtrip.test.ts drives executeFixture with a StubDriver and reads the emitted record). Observed in eval-infra PR #33 (driver/opencode-driver.ts, driver/run-eval.ts).
