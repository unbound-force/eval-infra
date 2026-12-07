---
tag: ci-cd
author: jay-flowers
category: gotcha
created_at: 2026-12-07T19:03:25Z
identity: ci-cd-20261207T190325-jay-flowers
tier: draft
as_of: "eval-infra@af54ce2acbc54624d221c6e886d2ebd6a704fd42"
---

A SHA-pinned usage example in documentation freezes the reusable workflow's calling convention at the pinned revision. When a change alters that convention (renamed secrets, dropped required permissions) but leaves the example's `uses:` pin on a pre-change SHA, the example becomes un-runnable even though every changed line is correct: the pinned callee still requires the old secrets (`required: true`) and the old permission grants, and GitHub rejects the call at validation or startup. The pin cannot move to the post-merge SHA before merge, so the same change must either annotate the example ("the pinned SHA predates this convention — re-resolve main before adopting"), switch to an `@<sha>` placeholder, or schedule the pin bump as the immediate post-merge commit. Observed in unbound-force/eval-infra PR #50 (Vertex→EnMaaS provider swap): the README example passed the new `opencode_config` secret while still pinned to the pre-change workflow revision, which requires the GCP secrets and `id-token: write`.
