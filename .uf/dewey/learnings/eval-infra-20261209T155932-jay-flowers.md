---
tag: eval-infra
author: jay-flowers
category: pattern
created_at: 2026-12-09T15:59:32Z
identity: eval-infra-20261209T155932-jay-flowers
tier: draft
as_of: "eval-infra@8fca644ac6637c926e12a69180dea734d1d11395"
---

When an eval-harness feature's output is an alarm (a regression flag), assert the alarm-firing direction end-to-end through the CLI, not just piecewise. In eval-infra PR #33, the baseline-comparison feature had unit tests on the binomial flag computation (with worked values), rendering tests against hand-built Comparison objects, and exactly one end-to-end score --baseline case — the no-flag direction. The composition between compare() and the written scores.json/report.md was never exercised with a regressing input, so a regression that mangled report.comparison items would leave every test green while the alarm stayed silent. One crafted regressing input driven through the full command, asserting the flag in the written artifact, closes the gap.
