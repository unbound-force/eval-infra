---
tag: review-loop
author: jay-flowers
category: pattern
created_at: 2026-12-10T15:45:00Z
identity: review-loop-20261210T154500-jay-flowers
tier: draft
as_of: "unbound-force/eval-infra@614c30c9cfa9b6da059d5c29f90b2be370b1051c"
---

When an iterated review re-reviews a cumulative diff after a fix iteration, check the open docs issues against the sections the iteration actually edited. Eval-infra iteration 2 extended AGENTS.md's profile paragraph (satisfying the lookup-order ask, #56) yet left #43 — the config-override semantics change tracked against that same paragraph — unsatisfied, so the same MEDIUM documentation gap re-blocks the next round. Rule for review loops: when editing the exact section an open issue names, either satisfy the issue in the same iteration or record the explicit decision to defer it; a partially-satisfied section silently converts advisories into recurring blockers.
