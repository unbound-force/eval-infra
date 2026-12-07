---
tag: test-quality
author: jay-flowers
category: pattern
created_at: 2026-12-07T19:50:07Z
identity: test-quality-20261207T195007-jay-flowers
tier: draft
as_of: "eval-infra@ec55c3e2de23cef48089247d600b11792957554e"
---

A stub-based contract test validates plumbing, not the external contract. When a test seam substitutes the boundary to a third-party service (SDK client, HTTP API), the stub restates the production code's assumed response shape, so field-name drift on the real side passes every test while production silently records nulls. Pin the real payload once — capture an actual response as a golden fixture and assert the field mapping against it — instead of trusting the stub's shape.
