---
tag: opencode-sdk
author: jay-flowers
category: gotcha
created_at: 2026-12-07T18:51:22Z
identity: opencode-sdk-20261207T185122-jay-flowers
tier: draft
as_of: "eval-infra@af54ce2acbc54624d221c6e886d2ebd6a704fd42"
---

@opencode-ai/sdk's createOpencodeServer (v2) spawns `opencode serve` synchronously at call time via cross-spawn and passes no cwd option — the child inherits the caller's process.cwd(), not the client's `directory` option. Server-side relative operations, including command-template shell expansions (!`cmd`), therefore run in the inherited cwd, not the session's directory. Readiness is detected by parsing stdout for "opencode server listening on <url>"; on startup timeout the SDK kills the child (stop(proc)), and the returned close() kills it too. To run the server in another directory, wrap the createOpencodeServer call in a chdir/restore helper: the spawn happens before the first await, so the cwd at call time is the cwd the child gets.
