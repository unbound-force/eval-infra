---
tag: eval-infra
author: jay-flowers
category: reference
created_at: 2026-12-10T15:20:16Z
identity: eval-infra-20261210T152016-jay-flowers
tier: draft
as_of: "eval-infra@01fe83c1be649c5a6848abcaa03c41d3787f20bd"
---

In eval-infra, AGENTS.md's "Scoring planted-defect evals" section is a spec-grade contract for driver/compare.ts and driver/score.ts: defaults window=3, alpha=0.05, clamp=[0.05,0.95], baseline-variant='baseline'; a planted defect flags when P(X<=k) < alpha and a clean scenario's false blocks flag when P(X>=k) < alpha, both at the clamped pooled-baseline rate — which yields the documented perfect-baseline boundary at window 3 (2/3 hits not flagged, 1/3 flagged: P(X<=2|3,0.95)=0.143, P(X<=1|3,0.95)=0.0073). Verified accurate against the code in the 037-us2-compare review. Any change to these defaults, flag directions, or the identical-across-reps note gating (valid runs >= 2 AND at least one finding AND identical digests) must update that AGENTS.md paragraph in the same change; it is the only consumer-facing documentation of the comparison CLI surface.
