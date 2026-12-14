---
tag: schema-contracts
author: jay-flowers
category: gotcha
created_at: 2026-12-14T15:19:41Z
identity: schema-contracts-20261214T151941-jay-flowers
tier: draft
as_of: "eval-infra@f31dcb11f6c7adbeab61cc4a2a42b453e3e4e950"
---

When a machine-read report schema gains an optional enum field that discriminates how a row's counts are interpreted (eval-infra's comparison `measure`: hit vs blocking vs false-block), the "absent means X" backward-compatibility default must be checked against every legacy row shape before it is written into the field description. A blanket default that is right for most rows (defect rows -> hit) inverts the reading of the rest (legacy clean-scenario rows: subject "false-block", counts are more-is-worse false blocks) — a consumer following the description reads bad rows as good. Prefer deriving the absent-field meaning from a field that already discriminates the legacy rows (the subject), state that derivation in the description, and mirror it in any renderer fallback.
