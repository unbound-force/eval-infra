---
tag: architecture
author: jay-flowers
category: pattern
created_at: 2026-12-08T19:48:59Z
identity: architecture-20261208T194859-jay-flowers
tier: draft
as_of: "eval-infra@ae87d56a893a4353277597ffdd6aae4bbfc379c6"
---

Extracting a data model from the rendering module prevents engine/renderer import cycles. In eval-infra, compare.ts (engine) imports type ScoreReport from report.ts while report.ts (renderer) imports type Comparison from compare.ts — the codebase's first module cycle, albeit type-only and runtime-erased. The convention packs forbid even type-only cycles (default AP-005, typescript AP-006) with a prescribed remedy: move the shared report types (ScoreReport and constituents) into a types module that both engines and renderers import. Type-only cycles are easy to introduce this way because each side only needs "one little type" from the other.
