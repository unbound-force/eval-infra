---
tag: error-handling
author: jay-flowers
category: pattern
created_at: 2026-12-10T15:44:54Z
identity: error-handling-20261210T154454-jay-flowers
tier: draft
as_of: "unbound-force/eval-infra@614c30c9cfa9b6da059d5c29f90b2be370b1051c"
---

When a reader iterates an untrusted file's arrays property by property, validating the container (`Array.isArray`) plus one sibling array elementwise is not enough — every array the consumer dereferences needs the same elementwise checks. In eval-infra's readBaselines (driver/compare.ts), the variant entries got a per-element validation specifically to avoid 'a bare TypeError with no file context', but the runs entries, which tally() dereferences even more heavily (r.variant, r.scenario, r.validity, r.hits), kept only the Array.isArray check, so a malformed runs entry still produces a context-free 'Cannot read properties of null' error that names neither the baseline directory nor the entry. Rule: enumerate the fields the consumer touches and mirror them one-for-one in the boundary validation; a comment claiming the check prevents context-free TypeErrors is the checklist of which arrays still need it.
