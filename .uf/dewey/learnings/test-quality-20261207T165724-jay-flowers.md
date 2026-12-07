---
tag: test-quality
author: jay-flowers
category: gotcha
created_at: 2026-12-07T16:57:24Z
identity: test-quality-20261207T165724-jay-flowers
tier: draft
as_of: "unbound-force/eval-infra@784d411c024506647f4c0db7698fdb03d2276a1f"
evidence:
  - "dispatch:80cd473d-aca1-4f19-9b98-73daab853ad1"
  - "pr:unbound-force/eval-infra#33"
---

In the @opencode-ai SDK, `createOpencodeServer` sets the spawned server's OPENCODE_CONFIG_CONTENT from its `config` option (default `{}`), discarding whatever the environment held — config injected via environment variable never reaches the server unless it is also passed as the `config` option. When the fix for such a defect is a single wiring line, a unit test of the adjacent pure helper does not guard it: deleting the wiring line leaves the suite green. Lock the fix at the boundary — add an injectable server factory to the driver's options object (the onEvent-hook precedent in DriverOptions), have the test's stub capture the constructed options and throw a sentinel to short-circuit the post-start health check, and assert the parsed config arrives in the captured options.
