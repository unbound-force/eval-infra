---
tag: action-pinning
author: jay-flowers
category: decision
created_at: 2026-12-06T22:11:06Z
identity: action-pinning-20261206T221106-jay-flowers
tier: draft
as_of: "eval-infra@f95403c6d0103b82b9133fbae3c5c1f109da1273"
---

When a repository's workflows already pin the same action at different majors (eval-infra: actions/checkout v7.0.1 in ci.yml vs v4 in reusable_opencode_eval.yml), a pin-to-SHA chore should pin each file's current major to the latest release within that major and defer major normalization to a dedicated follow-up PR. Mixing a major-version behavior change into a ref-integrity (supply-chain) diff couples two review concerns, obscures the security-relevant pin change, and makes the pinning commit non-revertible independently of the upgrade. Pinning within-major also keeps "latest release in major" a checkable pre-flight assertion (every pin verified against its tag AND confirmed latest-in-major).
