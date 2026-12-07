---
tag: test-quality
author: jay-flowers
category: gotcha
created_at: 2026-12-07T23:21:17Z
identity: test-quality-20261207T232117-jay-flowers
tier: draft
as_of: "eval-infra@63d31b26b1a90abb5b550cd14f57b32aee8fbb77"
---

Bind-port-0-then-release-then-hand-the-port-to-a-child is a TOCTOU race in tests. When another process takes the port in the gap, the child dies before writing its fixture files (pid/signals), and the failure surfaces far from the cause — a deadline timeout seconds later, or an ENOENT inside cleanup. Assert the child's readiness artifact (its pid file) exists before proceeding, so the race fails fast with a diagnosable message.
