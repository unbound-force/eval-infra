---
tag: spec-governance
author: jay-flowers
category: gotcha
created_at: 2026-12-08T19:49:08Z
identity: spec-governance-20261208T194908-jay-flowers
tier: draft
as_of: "eval-infra@ae87d56a893a4353277597ffdd6aae4bbfc379c6"
---

When a change cites FR-NNN / R-N / T-NNN identifiers, the artifact defining them must be committed in the same repository — otherwise requirements traceability silently degrades to PR titles and prose docs. In eval-infra, spec 037 has been cited by three consecutive PRs (#10, #11, and the pooled-baseline comparison PR: "spec 037 R5, FR-011, FR-012", "T040–T041", "TC-006", PR title "spec 037 US2") yet no spec 037 exists under specs/ or openspec/changes/, so reviewers cannot verify acceptance criteria, FR boundaries, or the US2/US3 scope split the citations assume. Reviewers should treat unresolvable requirement citations as a metadata finding even when the code matches its prose documentation.
