---
tag: schema-sync
author: jay-flowers
category: gotcha
created_at: 2026-12-10T21:03:51Z
identity: schema-sync-20261210T210351-jay-flowers
tier: draft
as_of: "eval-infra@d1ae9c1fa8e221d4c4ca09f3c64613a759226193"
---

Adding, renaming, or re-describing fields in eval-infra's driver/schemas/score-report.schema.json creates a cross-repo documentation obligation: unbound-force/unbound-force's spec 037-review-council-evals holds a copy of the schema, and the driver pin there must be bumped for consumers to see the new fields. These post-merge obligations are conventionally noted only in the PR body (as in eval-infra PR #119), which buries them at merge — verified 2026-12-10 that no linked issue and no in-repo issue tracked the sync (searches for "schema", "037", and label "docs" found only #67, the schema-version convention). Schema-changing PRs in eval-infra should carry or link a durable tracking issue for the spec-copy sync and pin bump before merge; a Curator review of a schema-changing PR should verify that tracking exists.
