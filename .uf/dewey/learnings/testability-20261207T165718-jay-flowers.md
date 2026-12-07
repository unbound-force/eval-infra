---
tag: testability
author: jay-flowers
category: pattern
created_at: 2026-12-07T16:57:18Z
identity: testability-20261207T165718-jay-flowers
tier: draft
as_of: "unbound-force/eval-infra@784d411c024506647f4c0db7698fdb03d2276a1f"
evidence:
  - "dispatch:80cd473d-aca1-4f19-9b98-73daab853ad1"
  - "pr:unbound-force/eval-infra#33"
---

A wiring fix that passes a value through to a hard-instantiated external constructor is not locked in by unit tests of the pure helper it calls: deleting the wiring line leaves the suite green. To satisfy TC-006, inject the constructor as a factory dependency and assert the constructed options, so removing the wiring fails a test. Case: eval-infra PR #33 — @opencode-ai/sdk v2's createOpencodeServer replaces the spawned server's OPENCODE_CONFIG_CONTENT with its `config` option (default {}), so profile config_overrides silently never applied until OpencodeDriver.start() passed `config: inlineConfig(process.env.OPENCODE_CONFIG_CONTENT)`; only a factory-injection test observes that wiring without booting a real server.
