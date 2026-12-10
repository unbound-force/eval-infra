---
tag: test-isolation
author: jay-flowers
category: gotcha
created_at: 2026-12-10T15:20:21Z
identity: test-isolation-20261210T152021-jay-flowers
tier: draft
as_of: "eval-infra@01fe83c1be649c5a6848abcaa03c41d3787f20bd"
---

In eval-infra, a stub-driver seam on executeFixture (driverFactory) isolates the Opencode server, not the other unconditional side effects in the production path: preinstallPluginDeps still runs a real npm install against the runner's Opencode config dirs in every agent-settings round-trip test, mutating host state outside the repo and adding a network dependency to a unit test — observed once at 5784ms, past bun's 5s per-test default. The fix applied (raising the per-test timeout to 30s) treats the symptom; the durable pattern is to audit every unconditional host/network operation in the function under test when adding a test seam, and either route them through the injectable options the operation already exposes (preinstallPluginDeps takes env/home/run) or redirect HOME/XDG_CONFIG_HOME into the test's mkdtemp. Rule: when contract-testing a production orchestration path with a stub for its heaviest dependency, place the stub seam after enumerating ALL non-hermetic operations the path performs, or sandbox the environment they touch.
