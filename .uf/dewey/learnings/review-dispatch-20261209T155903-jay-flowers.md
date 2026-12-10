---
tag: review-dispatch
author: jay-flowers
category: pattern
created_at: 2026-12-09T15:59:03Z
identity: review-dispatch-20261209T155903-jay-flowers
tier: draft
as_of: "eval-infra@8fca644ac6637c926e12a69180dea734d1d11395"
---

When a policy is extracted from a CLI main() into a testable function (e.g. applyProfileDecision for profile override mode-independence), plain behavioral tests on the extracted function do not catch a regression that re-inlines the old logic in main(), because the extracted function can stay correct while call sites stop using it. Add a wiring-guard test that reads the source file and asserts (a) the minimum call-site count of the extracted function (definition + each integration point) and (b) that the forbidden legacy literal (e.g. the old `!== "baseline"` guard) no longer appears. Demonstrated in eval-infra driver/__tests__/profile-decision.test.ts: reversion of either the extraction or the old guard shape fails the suite even though the extracted function's own unit tests would still pass.
