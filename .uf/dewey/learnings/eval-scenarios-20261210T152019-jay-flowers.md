---
tag: eval-scenarios
author: jay-flowers
category: pattern
created_at: 2026-12-10T15:20:19Z
identity: eval-scenarios-20261210T152019-jay-flowers
tier: draft
as_of: "eval-infra@01fe83c1be649c5a6848abcaa03c41d3787f20bd"
---

A comparison-side invariant like "every profile feeding a pooled comparison records its resolved settings" must be enforced by a test over the shipped profile set, not left to per-profile authoring choices. In eval-infra branch 037-us2, both variant profiles carried record_agents with an explicit "so the override is verifiable" rationale while the control baseline.json omitted it — and the asymmetry survived two recorded prior learnings (eval-infra-20261209T155912, eval-scenarios-20261209T155927) that flagged exactly this gap, plus the shipped scenario-fixtures test, which validates answer keys and presence probes but no profile properties. Directory-scoped fixture tests assert only what their authors remembered to assert; invariants invoked in prose descriptions and code comments should be promoted into those tests the first time they are recorded as a learning, or every subsequent review re-litigates the same omission.
