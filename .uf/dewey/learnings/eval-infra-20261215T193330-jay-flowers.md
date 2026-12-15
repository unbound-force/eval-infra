---
tag: eval-infra
author: jay-flowers
category: pattern
created_at: 2026-12-15T19:33:30Z
identity: eval-infra-20261215T193330-jay-flowers
tier: draft
as_of: "eval-infra@c4feaec75854ddf97ea90db2b4cee637c843e213"
---

When a rendered report and its serialized artifact carry sibling measures, keep each display label traceable to its field name. eval-infra PR #126 repurposed the report column label "Blocking recall" for the new expected_blocking_recall while the identically named blocking_recall field moved to a "Blocking, all defects" column — a reader joining report.md to scores.json by name binds the wrong pair (golden t0.1 arm: 89% displayed under "Blocking recall" vs 60% stored in blocking_recall). A legend that names the fields alongside their definitions, the way AGENTS.md's scoring paragraph does, closes the gap without changing any computed value.
