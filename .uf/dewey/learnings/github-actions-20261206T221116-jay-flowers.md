---
tag: github-actions
author: jay-flowers
category: gotcha
created_at: 2026-12-06T22:11:16Z
identity: github-actions-20261206T221116-jay-flowers
tier: draft
as_of: "eval-infra@f95403c6d0103b82b9133fbae3c5c1f109da1273"
---

A repository's self-test of its own reusable workflow cannot pin that `uses:` reference to a commit SHA: the self-test must execute the workflow version under review, so the reference stays local and ref-less (eval-infra's ci_self_test.yml calls `./.github/workflows/reusable_opencode_eval.yml` with no @ref, resolving to the PR's merge commit). Pinning reviews applying CI-001 should treat self-referential/local reusable-workflow refs as a justified exemption while requiring every third-party action inside the called workflow to be SHA-pinned. Relatedly, header-comment usage examples showing `@main` for external callers are documentation of the caller-side pinning workflow (callers pin to a full SHA and re-resolve deliberately, as eval-infra's README instructs), not unpinned references to fix in a pinning PR.
