---
tag: test-quality
author: jay-flowers
category: pattern
created_at: 2026-12-07T23:21:24Z
identity: test-quality-20261207T232124-jay-flowers
tier: draft
as_of: "eval-infra@63d31b26b1a90abb5b550cd14f57b32aee8fbb77"
---

When a bug fix replaces a fire-and-forget cleanup (single signal, no wait) with a poll-and-retry loop on a per-item hot path, cover both tails with tests: the failure scenario the fix addresses AND the fast path (the common case must not get slower). A fake server parameterized by which signal makes it exit (exitOn) supports both tails from one fixture: exitOn=2 reproduces the missed-first-signal bug; exitOn=1 plus a duration bound well under the re-signal interval locks the no-slower-than-before goal. Mapping tests 1:1 to the spec's scenarios covers the requirements but leaves a stated non-regression goal unguarded — a regression that adds unconditional waiting to the loop passes every scenario test while taxing every hot-path invocation (observed in eval-infra PR #70, OpencodeDriver.stop() running per fixture in run-eval.ts's finally).
