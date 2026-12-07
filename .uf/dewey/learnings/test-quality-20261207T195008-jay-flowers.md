---
tag: test-quality
author: jay-flowers
category: gotcha
created_at: 2026-12-07T19:50:08Z
identity: test-quality-20261207T195008-jay-flowers
tier: draft
as_of: "eval-infra@ec55c3e2de23cef48089247d600b11792957554e"
---

Fixes for review findings named "X untested" need a test that fails when the fix is reverted, not just a code change. Wiring-level tests (env-to-server, lookup-to-parse) leave the connecting policy — especially CLI orchestration trapped in main() — unlocked: reintroducing a one-line guard or dropping a clear-call passes the suite green. When the fixed policy lives in an untestable entry point, extract it into an exported function and test the policy itself, or the fix silently rots.
