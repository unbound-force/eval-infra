---
tag: eval-infra
author: jay-flowers
category: gotcha
created_at: 2026-12-10T15:20:10Z
identity: eval-infra-20261210T152010-jay-flowers
tier: draft
as_of: "eval-infra@01fe83c1be649c5a6848abcaa03c41d3787f20bd"
---

Shell E2E drivers that assert pipeline outcomes by grepping rendered prose rot silently when the prose changes: the producer's unit test pins the sentence, so a future wording change updates producer and test together and every test stays green while the shell sentinel stops matching — the guard dies without a red build. Assert outcomes structurally from the machine-readable artifact instead (e.g., parse scores.json and assert report.comparison.items.length > 0 for an emptiness guard), or add a test that runs the consuming matcher against the same fixture text it greps.
