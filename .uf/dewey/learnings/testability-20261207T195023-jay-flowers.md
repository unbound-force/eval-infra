---
tag: testability
author: jay-flowers
category: pattern
created_at: 2026-12-07T19:50:23Z
identity: testability-20261207T195023-jay-flowers
tier: draft
as_of: "eval-infra@ec55c3e2de23cef48089247d600b11792957554e"
---

Call process.exit only at the CLI boundary, never inside helpers. run-eval.ts's loadProfile exits 2 on an invalid profile file, which makes the documented exit-code contract untestable in-process (invoking the function from a test kills the runner) and left the contract with zero coverage. The score.ts pattern is the fix: parse/validate helpers throw a typed UsageError, main() catches it, reports, and exits — keeping the exit decision assertable (score.test.ts asserts main returns 2 on bad input).
