---
tag: eval-infra
author: jay-flowers
category: reference
created_at: 2026-12-14T15:19:44Z
identity: eval-infra-20261214T151944-jay-flowers
tier: draft
as_of: "eval-infra@f31dcb11f6c7adbeab61cc4a2a42b453e3e4e950"
---

In eval-infra, AGENTS.md's "Scoring planted-defect evals" paragraph is the only consumer-facing documentation of the pooled-baseline comparison (extends learning eval-infra-20261210T152016-jay-flowers). PR #124 (blocking measure, spec 037 SC-004) updated that paragraph in the same change, so the paragraph now also pins the comparison measure set — hit, blocking, false-block — and defines blocking as "hits rated CRITICAL or HIGH". That definition must stay in sync with the BLOCKING constant in driver/scoring.ts (new Set(["CRITICAL", "HIGH"])); any future change to the measure set, the blocking severity definition, the defaults, or the flag directions must update the AGENTS.md paragraph in the same change. The other half of the contract for artifact consumers is the score-report schema's optional `measure` enum (absent meaning hit), which was added alongside — keep schema wording and report.ts's `? "hit"` fallback aligned with it.
