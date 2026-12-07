---
tag: testability
author: jay-flowers
category: pattern
created_at: 2026-12-07T19:50:02Z
identity: testability-20261207T195002-jay-flowers
tier: draft
as_of: "eval-infra@ec55c3e2de23cef48089247d600b11792957554e"
---

Default-parameter factory seams let contract tests exercise production code paths across networked boundaries without spawning processes. Two worked examples in eval-infra PR #33: opencode-driver's DriverOptions.serverFactory (start() hands the parsed OPENCODE_CONFIG_CONTENT to the factory; the test's stub captures the options and throws a sentinel before the health check, so the captured-config assertion fails if the wiring is removed) and run-eval's executeFixture driverFactory parameter (a stub driver round-trips agent_settings into run.json through the real run-record write). Key properties: the default parameter is the real implementation so production call sites are unchanged, and each test asserts on the captured inputs so the wiring under test is mutation-verified rather than merely executed.
