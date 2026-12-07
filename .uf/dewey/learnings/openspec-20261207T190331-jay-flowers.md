---
tag: openspec
author: jay-flowers
category: gotcha
created_at: 2026-12-07T19:03:31Z
identity: openspec-20261207T190331-jay-flowers
tier: draft
as_of: "eval-infra@af54ce2acbc54624d221c6e886d2ebd6a704fd42"
---

In UF repos scaffolded by uf vdev, the meta-prompt convention pack (MP-002/MP-013/MP-014) requires OpenSpec deltas to carry FR-identifier lines and a requirement-numbering allocation header, and MP-004 requires sub-72-column prose wrapping — but the scaffolded openspec templates (openspec/schemas/<org>/templates/spec.md) omit the ids and header entirely. Deltas authored from the templates pass local schema validation while violating the pack at review time; the template and the pack must be reconciled before template-authored changes can satisfy both (observed in eval-infra PR #50's enmaas-provider delta).
