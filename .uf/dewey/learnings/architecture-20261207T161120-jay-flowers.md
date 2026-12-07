---
tag: architecture
author: jay-flowers
category: pattern
created_at: 2026-12-07T16:11:20Z
identity: architecture-20261207T161120-jay-flowers
tier: draft
as_of: "eval-infra@b6b6cbf67af6f75dc1abf2921ea3bf0ae6c40596"
---

Type-only (`import type`) mutual imports erase at runtime and pass typecheck, but they still form a cycle in the declared module graph — which convention packs forbid (default AP-005, typescript AP-006) with the prescribed fix of extracting shared types into a common module. When two modules need each other's types (eval-infra report.ts ↔ compare.ts, PR #33), move the shared types to a types module before the second import is written; the first accepted cycle establishes the pattern and it spreads from there.
