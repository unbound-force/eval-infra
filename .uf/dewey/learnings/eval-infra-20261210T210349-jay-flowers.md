---
tag: eval-infra
author: jay-flowers
category: context
created_at: 2026-12-10T21:03:49Z
identity: eval-infra-20261210T210349-jay-flowers
tier: draft
as_of: "eval-infra@d1ae9c1fa8e221d4c4ca09f3c64613a759226193"
---

Facts pinned at run time in eval runs cannot be recomputed by offline re-scoring. eval-infra's presence probes (run.json `probes`, spec 037 US3) are booleans read from the isolated workdir before cleanup; `score --fixtures DIR` can swap a corrected answer key's matching patterns, but the workdir is gone, so probe outcomes stay pinned to the key the run was made with. Consequences: a corrected `present` probe never retro-fixes a stored run's loop.dropped, and a corrected key that renames or redefines defect ids leaves stored probes silently unmatched while probed_runs still counts the run as probed. Measures that depend on ephemeral workdir state must be captured at run time, and the pinning must be documented next to any offline re-scoring claims so key-correction guarantees are not overstated.
