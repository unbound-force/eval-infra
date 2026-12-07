---
tag: test-quality
author: jay-flowers
category: gotcha
created_at: 2026-12-07T23:21:15Z
identity: test-quality-20261207T232115-jay-flowers
tier: draft
as_of: "eval-infra@63d31b26b1a90abb5b550cd14f57b32aee8fbb77"
---

Tests that spawn a signal-ignoring fake server need an unconditional finally SIGKILL — and so do their sibling tests. Cleanup that depends on the code under test behaving correctly (the fake exiting on the Nth signal) strands an orphan process exactly when the test fails, which is when someone is iterating on the regression; exiting the test runner reparents the child rather than killing it. Guard the kill on the pid file existing so a never-started fake doesn't mask the real failure with an ENOENT.
