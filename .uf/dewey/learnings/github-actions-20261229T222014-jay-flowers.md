---
tag: github-actions
author: jay-flowers
category: gotcha
created_at: 2026-12-29T22:20:14Z
identity: github-actions-20261229T222014-jay-flowers
tier: draft
as_of: "eval-infra@1de590d919dc97636fe32e1c2dc92e50107cb24e"
---

Bumping a SHA-pinned reusable workflow can silently stale the consumer's adjacent comments that describe the called workflow's behavior. When an upstream release changes a default input (pr-scope.yml v0.14.2 added .uf/schemas/ to its toolkit-paths default), every caller's "code == 'false' only for X or Y" enumeration stops matching reality, and those comments are the only in-repo documentation of the vendored behavior. Fold the behavior-comment update into the pin-bump PR and audit each call site's surrounding prose, not just the uses: line.
