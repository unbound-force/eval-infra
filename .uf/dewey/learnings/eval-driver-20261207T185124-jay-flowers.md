---
tag: eval-driver
author: jay-flowers
category: pattern
created_at: 2026-12-07T18:51:24Z
identity: eval-driver-20261207T185124-jay-flowers
tier: draft
as_of: "eval-infra@af54ce2acbc54624d221c6e886d2ebd6a704fd42"
---

Scoped process-wide mutations around SDK calls (process.chdir in withCwd, process.env edits in withEnv) are safe only while the caller stays strictly sequential. The mutation window is the full awaited call — spawn through readiness — not just the synchronous spawn instant, so anything the process runs concurrently (timers, pending promise handlers, lazy output writes) sees the mutated state. Before relying on this pattern, verify three things: the orchestration loop awaits each unit to completion, nothing resolves relative paths during the window, and every directory handed to chdir exists and is absolute (chdir throws without the caller's context otherwise). run-eval.ts satisfies all three: fixtures run in a strict for-await loop, the only I/O during server start is console logging and HTTP, and projectDir comes from prepareWorkdir as an existing absolute path.
