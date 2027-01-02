---
tag: error-handling
author: jay-flowers
category: gotcha
created_at: 2027-01-02T02:16:47Z
identity: error-handling-20270102T021647-jay-flowers
tier: draft
as_of: "eval-infra@facb22b3f047738af5b116c6851ecb6b68bed8d9"
evidence:
  - "driver/opencode-driver.ts"
  - "openspec/changes/opencode-v2-driver/design.md"
---

In Bun/Node, an exception thrown while parsing child-process output inside a 'data' event handler is an uncaught exception: it bypasses the enclosing Promise's reject path entirely, crashes the process, and orphans the spawned child (which keeps its port). Readiness gates that parse child stdout (e.g. `new URL(announced)` on a `server listening on` line) must wrap the parse in try/catch and route failures to the gate's own fail() path so a malformed line from a broken binary fails closed with the gate's bounded, redacted error instead of a stack trace and an orphaned server.
