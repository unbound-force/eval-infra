---
tag: schema-evolution
author: jay-flowers
category: gotcha
created_at: 2026-12-14T15:19:43Z
identity: schema-evolution-20261214T151943-jay-flowers
tier: draft
as_of: "eval-infra@f31dcb11f6c7adbeab61cc4a2a42b453e3e4e950"
---

When a versioned JSON report schema gains an optional enum field whose absence must stay valid for reports written by older producers, check the default meaning of absence against every legacy row shape the field can appear on — absence equals "the new default value" only where the legacy row could not have meant something else. In eval-infra's score-report schema, comparison items gained `measure` (hit | blocking | false-block) with the documented default "absent means hit", but legacy clean-scenario items (subject "false-block") counted false blocks, so for them absence means false-block. Where a legacy sibling field (here `subject`) already implies the new field's value, derive the legacy default from it rather than a single literal, and keep the TypeScript type's optionality aligned with the schema's so the absence question stays visible at compile time.
