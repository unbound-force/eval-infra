---
tag: process-lifecycle
author: jay-flowers
category: gotcha
created_at: 2026-12-07T23:21:04Z
identity: process-lifecycle-20261207T232104-jay-flowers
tier: draft
as_of: "eval-infra@63d31b26b1a90abb5b550cd14f57b32aee8fbb77"
---

A shutdown loop keyed on "port is free" must still deliver the first termination signal unconditionally. Keying both the wait AND the signalling on the port probe silently drops cleanup for the alive-but-not-listening case — a listener that crashed, or a server that announced a port it never bound (e.g. a test fake) — leaving the process orphaned with no signal at all. Signal once up front, then loop on the port. Observed in eval-infra PR #70 (OpencodeDriver.stop): the rewritten stop() placed server.close() inside the `while (await isListening(...))` loop, regressing the old unconditional first SIGTERM; the repo's own pre-existing test fake (`echo "listening on http://127.0.0.1:9"; exec sleep 30`) went from killed-at-stop to leaking for 30s.
