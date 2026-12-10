---
tag: eval-infra
author: jay-flowers
category: gotcha
created_at: 2026-12-10T15:45:05Z
identity: eval-infra-20261210T154505-jay-flowers
tier: draft
as_of: "unbound-force/eval-infra@614c30c9cfa9b6da059d5c29f90b2be370b1051c"
---

In a consumer-facing contract paragraph that defines two opposite statistical flag directions (eval-infra AGENTS.md: defects flag on the lower tail P(X<=k)<alpha, false blocks on the upper tail P(X>=k)<alpha), a worked numeric example must scope itself to the direction it illustrates. A "perfect baseline" clamps to opposite ends of the rate interval in the two directions — 3/3 hits clamp to 0.95 for defects, 0/3 false blocks clamp to 0.05 — so an unscoped boundary sentence like "2/3 is not flagged and 1/3 is" reads backwards for the mirrored direction. Fix pattern: scope the example ("for a defect, against a baseline that caught 3/3: 2/3 not flagged, 1/3 flagged") and either give the mirrored example for the other tail or point at the test that pins it. The pinning test exists (compare.test.ts "false blocks use the upper tail"), so the doc and the code disagree only in the reader's most likely reading.
