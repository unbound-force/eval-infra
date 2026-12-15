---
tag: eval-infra
author: jay-flowers
category: gotcha
created_at: 2026-12-15T19:33:31Z
identity: eval-infra-20261215T193331-jay-flowers
tier: draft
as_of: "eval-infra@c4feaec75854ddf97ea90db2b4cee637c843e213"
---

Adding an optional property to a cross-repo-consumed JSON schema is backward-compatible in only one direction: old artifacts stay valid against the new schema, but new artifacts fail against a consumer's stale synced schema copy whenever the schema object sets additionalProperties: false (eval-infra's score-report variants object does). The consumer-side schema sync is therefore a correctness requirement of adoption, not optional polish — pair the property addition with a tracked follow-up issue for the consumer's schema sync and driver pin bump so the two cannot drift apart, rather than a PR-body note that disappears at merge.
