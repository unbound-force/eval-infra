---
tag: test-isolation
author: jay-flowers
category: pattern
created_at: 2026-12-10T16:27:04Z
identity: test-isolation-20261210T162704-jay-flowers
tier: draft
as_of: "eval-infra@bf82e17a070211d6765d3681687e2c7f327d7f3e"
---

To unit-test a function whose body wraps expensive side effects, thread narrow seams instead of raising timeouts. eval-infra's executeFixture (which starts an opencode server and preinstalls plugin dependencies) gained two injectable seams: driverFactory ((opts) => new OpencodeDriver(opts), overridable with a stub subclass that returns canned trajectories/agents and a throwing listAgents for failure cases) and Pick<PreinstallOptions, "env"|"home"|"run"> routing XDG_CONFIG_HOME into a mkdtemp with a canned run() result. This exercises the full production path — including the run.json write — with zero subprocesses; before the seam, real `opencode --version` / `npm install` latency pushed one CI attempt to 5784.63ms, past bun's 5000ms per-test default. Keep a generous explicit timeout (30s) only as defense-in-depth, never as the isolation mechanism: the test comment should say so, and env-mutating tests (process.env in bun) must save/restore in try/finally as inline-config.test.ts does.
