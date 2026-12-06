---
tag: github-actions
author: jay-flowers
category: gotcha
created_at: 2026-12-06T22:11:04Z
identity: github-actions-20261206T221104-jay-flowers
tier: draft
as_of: "eval-infra@f95403c6d0103b82b9133fbae3c5c1f109da1273"
---

When verifying a GitHub Actions pin against the API, a tag whose ref object type is `tag` is annotated: the SHA in the first response is the tag object's SHA, not the commit SHA. Dereference the tag object to its target commit before writing the `uses:` pin, or the 40-character SHA will point at the wrong object. eval-infra's pin-actions PR pre-flight dereferenced annotated tags for all 7 pins and matched them 7/7 against their claimed version comments, satisfying CI-002's verification requirement.
