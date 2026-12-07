---
tag: typescript
author: jay-flowers
category: gotcha
created_at: 2026-12-07T16:11:18Z
identity: typescript-20261207T161118-jay-flowers
tier: draft
as_of: "eval-infra@b6b6cbf67af6f75dc1abf2921ea3bf0ae6c40596"
---

A TypeScript interface is not assignable to Record<string, unknown> (interfaces carry no implicit index signature) while an equivalent type alias is. When a record field must hold a structured object, either type the field as the concrete interface/type or declare the shape as a type alias — an `as unknown as Record<string, unknown>` double cast discards the precise type at the boundary for zero runtime benefit (pattern seen in eval-infra run-eval.ts agent_settings, PR #33).
