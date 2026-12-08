---
tag: documentation
author: jay-flowers
category: pattern
created_at: 2026-12-08T19:27:03Z
identity: documentation-20261208T192703-jay-flowers
tier: draft
as_of: "eval-infra@e5687b3f760986f6840dc6e84374ebf125c40898"
---

When a change widens a reusable workflow's accepted secret format (eval-infra PR #82: `opencode_config` from JSON-only to JSON or JSONC), every surface documenting the input contract must move in the same PR: the workflow secret's `description` field, the failure-path `::error::` messages, the consumer-facing README section, and the scenario blocks of the governing OpenSpec change. PR #82 updated the first three but left the unarchived enmaas-provider delta's scenario ("GIVEN opencode_config isn't JSON ... THEN it fails") stating a failure trigger the change removed. Spec scenarios double as input-contract documentation and go stale silently when behavior widens — when a secret's format or semantics change, grep the repo for the secret's name to find every documenting surface.
