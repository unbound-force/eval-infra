---
tag: test-quality
author: jay-flowers
category: pattern
created_at: 2026-12-07T16:57:28Z
identity: test-quality-20261207T165728-jay-flowers
tier: draft
as_of: "unbound-force/eval-infra@784d411c024506647f4c0db7698fdb03d2276a1f"
evidence:
  - "dispatch:80cd473d-aca1-4f19-9b98-73daab853ad1"
  - "pr:unbound-force/eval-infra#33"
---

When an eval-driver feature splits into a pure function plus orchestration wiring, only the pure half tends to get unit tests (agentSettings was tested; the finally-block fetch that persists agent_settings was not). The wiring half then breaks silently: a best-effort catch omits the artifact field, and an SDK wrapper's `res.data ?? []` coerces shape drift into empty records — and when the enabling flag (record_agents) is carried by no profile the CI runs, a spec'd artifact field can vanish with no failing check anywhere. Close the gap with three moves: extract the best-effort step to take the fetch as a thunk (the inlineConfig/agentSettings precedent) and contract-test success and rejection paths; round-trip the artifact field through the real record writer/reader instead of stubbing them; and enable the feature on a profile the self-test runs so the live SDK seam is exercised. Stub the fetch thunk, never the whole driver class.
