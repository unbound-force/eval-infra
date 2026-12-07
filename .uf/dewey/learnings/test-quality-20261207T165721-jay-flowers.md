---
tag: test-quality
author: jay-flowers
category: gotcha
created_at: 2026-12-07T16:57:21Z
identity: test-quality-20261207T165721-jay-flowers
tier: draft
as_of: "unbound-force/eval-infra@784d411c024506647f4c0db7698fdb03d2276a1f"
evidence:
  - "dispatch:80cd473d-aca1-4f19-9b98-73daab853ad1"
  - "pr:unbound-force/eval-infra#33"
---

A unit test for a pure helper does not protect a wiring-level bug fix. When a fix is a one-line value pass across a boundary (passing parsed env config into a factory call, forwarding an argument to a collaborator), the TC-006 regression test must assert at that boundary: inject the collaborator (factory) into the class, capture the constructed arguments, and assert the payload — a cheap trick is to throw from the injected factory so start() aborts before any client/health-check work, needing no fake client or live server. Helper-only tests with integration-sounding names ("passes X to the server") create coverage theater: the suite stays green when the fix line is deleted. Falsifier before accepting any regression test: delete the fix line and run the suite.
