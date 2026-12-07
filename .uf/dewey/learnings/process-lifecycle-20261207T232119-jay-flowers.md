---
tag: process-lifecycle
author: jay-flowers
category: gotcha
created_at: 2026-12-07T23:21:19Z
identity: process-lifecycle-20261207T232119-jay-flowers
tier: draft
as_of: "eval-infra@63d31b26b1a90abb5b550cd14f57b32aee8fbb77"
---

Wrapping a subprocess cleanup in a poll-until-free loop silently weakens the cleanup contract when the first termination signal becomes conditional on the probe: any probe error that reads as "resource free" (e.g., a TCP connect error in an isListening-style check) makes stop() return without ever signalling, where the pre-loop code signalled unconditionally. Send the original termination once, before entering the poll loop, and let the poll gate only the re-signals. Observed reviewing eval-infra PR #70 (driver/opencode-driver.ts stop(), which polls the server's port and re-sends the SDK close()'s SIGTERM every 3s): the @opencode-ai/sdk's createOpencodeServer resolves only after the spawned server prints its "opencode server listening" line, so a resolved server handle implies a bound port and the realistic window is narrow — but the one-line fix removes the failure class entirely.
