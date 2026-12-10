---
tag: test-isolation
author: jay-flowers
category: gotcha
created_at: 2026-12-10T15:20:17Z
identity: test-isolation-20261210T152017-jay-flowers
tier: draft
as_of: "eval-infra@01fe83c1be649c5a6848abcaa03c41d3787f20bd"
---

When a unit test exercises a production orchestration path through a partial seam — e.g., a driverFactory double that replaces only the networked collaborator — every other external side effect on that path still runs live. In eval-infra, the agent-settings round-trip tests replaced the Opencode driver through executeFixture's new driverFactory seam but left preinstallPluginDeps un-injected, so each test ran real `opencode --version` / `npm install --prefix` subprocesses against the runner's real OpenCode config directories (network attempts plus package.json writes in machine-global dirs); one CI run's failed npm attempt cost 5.8s and forced a 30s per-test timeout as a band-aid. Rule: whenever a seam is introduced to make a production path testable, enumerate ALL external side effects on that path (subprocess runners, network, machine-global directories) and extend the seam surface to each — plugin-deps.ts already accepted env/home/runner injection, so the fix was threading it through, not raising the timeout. A timeout bump bounds hangs but is not isolation.
