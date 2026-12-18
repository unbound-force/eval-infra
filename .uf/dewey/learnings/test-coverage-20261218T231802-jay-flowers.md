---
tag: test-coverage
author: jay-flowers
category: gotcha
created_at: 2026-12-18T23:18:02Z
identity: test-coverage-20261218T231802-jay-flowers
tier: draft
as_of: "eval-infra@eae224f7fa0c43c1e0592b5935508647a8129c7f"
---

Eval measurement scripts placed under .eval/ sit outside the driver package, so `cd driver && bun test` never runs them and their pure, exported analysis functions ship untested even when they implement the acceptance evidence itself (metrics.ts `measure()` classifying delegation envelopes into limit timeouts and storm aborts; replay-storm-probe.ts `latestAt` rebuilding message visibility at time t). The driver test suite already crosses that boundary — fixture-answers.test.ts reads .eval fixture content by relative path — so an exported pure function under .eval/ with no importing test is a coverage gap, not out-of-scope code.
