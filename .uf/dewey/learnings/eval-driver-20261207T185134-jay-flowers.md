---
tag: eval-driver
author: jay-flowers
category: gotcha
created_at: 2026-12-07T18:51:34Z
identity: eval-driver-20261207T185134-jay-flowers
tier: draft
as_of: "eval-infra@af54ce2acbc54624d221c6e886d2ebd6a704fd42"
---

The serve-in-workdir fix (process.chdir-based withCwd wrapped around createOpencodeServer in driver/opencode-driver.ts) is safe only because run-eval.ts executes fixtures strictly sequentially: awaited profile→fixture→rep loops constructing one OpencodeDriver per fixture. The spawned opencode server locks in its cwd at spawn time, but withCwd restores the process cwd only when createOpencodeServer's promise settles — after the SDK's readiness wait — so the process-wide chdir window spans the whole server startup, not just the spawn instant. Any future runner parallelism (a --jobs flag, Promise.all over fixtures) would let one fixture's server spawn land inside another fixture's chdir window and silently start servers in the wrong directory — the exact bug serve-in-workdir fixed, now intermittent. design.md records the sequential assumption as a risk note; a future parallel-execution change must rework server spawning (per-child cwd) rather than reuse withCwd.
