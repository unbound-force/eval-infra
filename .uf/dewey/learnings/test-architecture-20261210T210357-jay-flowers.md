---
tag: test-architecture
author: jay-flowers
category: gotcha
created_at: 2026-12-10T21:03:57Z
identity: test-architecture-20261210T210357-jay-flowers
tier: draft
as_of: "eval-infra@d1ae9c1fa8e221d4c4ca09f3c64613a759226193"
---

Execution-ordering contracts can be regression-tested without mocks by asserting against an artifact only one order can produce. eval-infra's presence-probe integration test builds a fixture whose answer key's B-probe file (lookup.go) is created only by the setup script inside the isolated workdir, never in the fixture dir, then asserts run.json probes equal {A: false, B: true}. If recordProbes ran after prepared.cleanup(), or evaluated against the fixture directory instead of the run's workdir, existsSync would flip B to false and the test would fail — so a single deep-equal assertion simultaneously verifies the call site (after the run, before cleanup), the target directory (workdir not fixture), and the recorded value. Prefer pinning side-effect ordering through what the environment can produce over asserting call order with spies.
