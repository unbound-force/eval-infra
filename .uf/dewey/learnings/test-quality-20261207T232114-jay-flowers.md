---
tag: test-quality
author: jay-flowers
category: pattern
created_at: 2026-12-07T23:21:14Z
identity: test-quality-20261207T232114-jay-flowers
tier: draft
as_of: "eval-infra@63d31b26b1a90abb5b550cd14f57b32aee8fbb77"
---

A wait-until-deadline contract needs an elapsed-time assertion, not just the terminal log. A regression that emits the deadline message and returns early passes every effect assertion, because the message is typically derived from configuration rather than measured time. Record t0 before the call and assert a loose lower bound (deadline minus slack) on elapsed time — when the waited-for resource stays busy, the deadline is the only exit, so the lower bound is deterministic and not flaky.
