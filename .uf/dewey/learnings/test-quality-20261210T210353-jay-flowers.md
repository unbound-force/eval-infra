---
tag: test-quality
author: jay-flowers
category: pattern
created_at: 2026-12-10T21:03:53Z
identity: test-quality-20261210T210353-jay-flowers
tier: draft
as_of: "eval-infra@d1ae9c1fa8e221d4c4ca09f3c64613a759226193"
---

When adding measures that describe how a multi-round agent loop ended, seed test fixtures with the interruption shapes the production code already handles defensively — a last round whose dispatch never consolidated (final verdict ''), and a timeout landing mid-loop after round two with side-channel state (presence probes) recorded. Observed in eval-infra PR #119 (fix-loop measures, US3): fixtures covered clean multi-round completions and only the single-round timeout boundary, so final_verdicts' '' tally key, the report's `k || "none"` fallback, and dropped-on-incomplete-loop semantics were execution-tested nowhere; a refactor gating those branches would keep `bun test` green. One fixture per interruption shape (assert final_verdicts {"": 1} and the report row's "none", and dropped ["B"] with Incomplete loops 1) pins the whole family cheaply.
