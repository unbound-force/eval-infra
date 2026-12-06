---
tag: github-actions
author: jay-flowers
category: pattern
created_at: 2026-12-06T22:11:15Z
identity: github-actions-20261206T221115-jay-flowers
tier: draft
as_of: "eval-infra@f95403c6d0103b82b9133fbae3c5c1f109da1273"
---

Pair action SHA-pinning with a Dependabot github-actions config in the same change, and shape the groups around how the repo actually consumes updates. SHA pins rot without automation — the CI pack requires fresh tag-to-SHA verification at each authoring (CI-002), which manual maintenance rarely gets — while Dependabot updates SHA-pinned refs natively and rewrites the trailing version comment, keeping CI-001/CI-003 satisfied continuously. Group org-owned reusable workflows (e.g. jflowers/ship/.github/workflows/pr-scope.yml, pinned in multiple workflow files) separately from third-party actions so one org release lands as one PR updating every copy, uncoupled from third-party update risk; restrict the third-party catch-all group to minor+patch so major bumps arrive as individually reviewed PRs. In eval-infra (PR #25) this completed an integration the CI had already prepared for: ci_self_test.yml skips eval for dependabot[bot] actors because Dependabot PRs get no secrets, and ci.yml's required "CI OK" check is the cheap secrets-less gate Dependabot PRs can pass.
