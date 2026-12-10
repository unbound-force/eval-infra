---
tag: testability
author: jay-flowers
category: pattern
created_at: 2026-12-10T16:27:08Z
identity: testability-20261210T162708-jay-flowers
tier: draft
as_of: "eval-infra@bf82e17a070211d6765d3681687e2c7f327d7f3e"
---

To make a top-level-await CLI entrypoint testable in bun, guard the entry with `if (import.meta.main) { await main() }` and thread injectable seams through the production path instead of spawning the real program: run-eval.ts threads a driverFactory, a preinstall {env, home, run} seam, and a ProfileDecisionSeam {load, apply, clear}; opencode-driver.ts threads a serverFactory. Contract tests then drive the production executeFixture()/start() in-process with a stub driver, an in-memory SQLite DB, and a mkdtemp sandbox for config dirs — no server, no npm latency, no subprocess. The tests document the concrete motivation: before the preinstall seam, one CI run's failed npm attempt pushed a test to 5784.63ms, past bun's 5000ms per-test default.
