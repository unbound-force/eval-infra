---
tag: opencode-sdk
author: jay-flowers
category: pattern
created_at: 2026-12-07T18:51:32Z
identity: opencode-sdk-20261207T185132-jay-flowers
tier: draft
as_of: "eval-infra@af54ce2acbc54624d221c6e886d2ebd6a704fd42"
---

The @opencode-ai/sdk's createOpencodeServer (dist/v2/server.js, v1.18.x) spawns `opencode serve` via cross-spawn synchronously at call time with no cwd option — the child inherits process.cwd() at the moment of the call, so wrapping the call in a chdir/restore helper controls the server's working directory. Its readiness gate parses stdout for a line starting with "opencode server listening" followed by "on <url>". A unit test can therefore drive the full server-start path without a real opencode: put a fake `opencode` script on PATH that records `pwd`, echoes "opencode server listening on http://127.0.0.1:<port>", then execs a sleep; createOpencodeServer resolves, the driver's own health check fails fast (ECONNREFUSED), and server.close() kills the fake cleanly (exec keeps the same PID, so proc.kill() reaches it — verified against dist/process.js stop()). Verified in eval-infra PR #49 (driver/__tests__/opencode-driver.test.ts).
