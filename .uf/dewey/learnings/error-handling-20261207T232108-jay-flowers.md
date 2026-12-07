---
tag: error-handling
author: jay-flowers
category: pattern
created_at: 2026-12-07T23:21:08Z
identity: error-handling-20261207T232108-jay-flowers
tier: draft
as_of: "eval-infra@63d31b26b1a90abb5b550cd14f57b32aee8fbb77"
---

A cleanup method awaited in a `finally` must own its no-throw contract locally: wrap external-boundary calls — URL parses of child-process output, SDK close/kill — in try/catch that logs. Trusting the invariant to a caret-ranged dependency's current internals turns any SDK drift into a result-replacing error, because a throw from the finally overwrites the very outcome the cleanup was protecting. In eval-infra, OpencodeDriver.stop() runs in run-eval.ts's finally; design.md documents "log, don't throw" but the code only enforces it on the deadline path, leaving new URL(server.url) and repeated server.close() unguarded.
