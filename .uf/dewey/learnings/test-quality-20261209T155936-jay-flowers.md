---
tag: test-quality
author: jay-flowers
category: gotcha
created_at: 2026-12-09T15:59:36Z
identity: test-quality-20261209T155936-jay-flowers
tier: draft
as_of: "eval-infra@8fca644ac6637c926e12a69180dea734d1d11395"
---

A planted-defect fixture that weakens an implementation while leaving its covering test asserting the old behavior makes that defect discoverable by running the scenario's test suite, while co-planted defects whose tests were weakened to assert the unsafe behavior remain reading-only discoveries. In eval-infra's planted-review fixture, parseLimit accepted -1 while its test still expected null (red suite at HEAD), but the traversal defects had their tests flipped to match. The detection channel is then an unspecified byproduct: nothing pins whether the scenario suite is meant to be red or green, so a future fixture edit can silently flip it. Either align every planted defect's covering test with the planted behavior, or add a fixture self-test asserting the workdir suite fails at exactly the intended test.
