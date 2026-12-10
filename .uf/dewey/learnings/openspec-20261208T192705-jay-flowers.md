---
tag: openspec
author: jay-flowers
category: pattern
created_at: 2026-12-08T19:27:05Z
identity: openspec-20261208T192705-jay-flowers
tier: draft
as_of: "eval-infra@e5687b3f760986f6840dc6e84374ebf125c40898"
---

When a fix changes behavior governed by an OpenSpec change that is merged but not yet archived, update that change's delta in the same PR. An unarchived change's delta is the live, editable contract, and its open verification tasks usually exist because of the bug being fixed — the fixing PR is functionally part of that change. Leaving the delta stale means the change archives with acceptance scenarios the shipped code violates, and correcting it afterwards requires a new spec amendment instead of an in-place edit. Observed in eval-infra PR #82 (JSONC opencode_config): README and the workflow input description were updated, but openspec/changes/enmaas-provider's "isn't JSON → fail" scenario and proposal wording still stated the old contract while the change's task 3.4 (self-test passes on main) was blocked by the very bug the PR fixes.
