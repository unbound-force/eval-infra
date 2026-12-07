---
tag: opencode-sdk
author: jay-flowers
category: reference
created_at: 2026-12-07T23:21:07Z
identity: opencode-sdk-20261207T232107-jay-flowers
tier: draft
as_of: "eval-infra@63d31b26b1a90abb5b550cd14f57b32aee8fbb77"
---

@opencode-ai/sdk 1.18.x createOpencodeServer internals, verified in dist/server.js and dist/process.js of 1.18.11: it spawns `opencode serve --hostname=... --port=...` via cross-spawn with OPENCODE_CONFIG_CONTENT in env; resolves the returned url by regex /on\s+(https?:\/\/[^\s]+)/ against the child's stdout line "opencode server listening on ..." (the regex admits strings the URL constructor rejects, e.g. `http://:4096`); and close() = clear() + stop(proc), where stop(proc) no-ops once proc.exitCode or proc.signalCode is non-null — so repeated close() is safe, but the child process handle is never exposed: no exit-wait and no SIGKILL are possible through the SDK, which is why port probing is the only observable shutdown signal available to consumers.
