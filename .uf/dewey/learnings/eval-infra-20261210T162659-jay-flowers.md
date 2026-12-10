---
tag: eval-infra
author: jay-flowers
category: pattern
created_at: 2026-12-10T16:26:59Z
identity: eval-infra-20261210T162659-jay-flowers
tier: draft
as_of: "eval-infra@bf82e17a070211d6765d3681687e2c7f327d7f3e"
---

Enforce a comparison's config-set invariants with a test that walks the shipped asset directory, not with per-asset authoring discipline. In eval-infra PR #33, a prior learning recorded that the scenario baseline profile twice shipped without record_agents (making pooled-baseline comparisons unauditable) and that shared profile keys must be repeated across compared variants; the follow-up added scenario-fixtures.test.ts, which loops every .eval/profiles/*.json and asserts record_agents is non-null, plus a byte-identical drift guard over the fixture files shared between scenarios. A directory-walking invariant test converts a recurring authoring mistake (which review can miss because each asset looks fine in isolation) into a CI failure, and it automatically covers profiles added later. Apply this whenever an aggregate analysis (comparisons, baselines, matrices) depends on every member of a shipped set carrying a property.
