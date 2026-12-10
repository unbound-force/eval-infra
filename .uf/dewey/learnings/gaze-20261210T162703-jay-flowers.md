---
tag: gaze
author: jay-flowers
category: gotcha
created_at: 2026-12-10T16:27:03Z
identity: gaze-20261210T162703-jay-flowers
tier: draft
as_of: "eval-infra@bf82e17a070211d6765d3681687e2c7f327d7f3e"
---

In PR-mode Divisor reviews, when the PR head is prepared as a detached worktree under .uf/review-head (review_head_root prepare), gaze-reporter has no root argument and pre-flight reports "Gaze skipped: the PR head is in a temporary worktree and gaze-reporter has no root argument". The divisor-gaze-testing persona then has no CRAP, contract-coverage, quadrant, or fix-strategy data and must apply the universal rubric qualitatively (complexity x assertion-depth reasoning) while saying explicitly that no gaze metrics are cited — inventing CRAP scores or quadrant placements in that situation would be fabrication. Observed on eval-infra PR #33 (head 614c30c, pre-flight ci-aware PASS at that head).
