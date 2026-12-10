---
tag: eval-infra
author: jay-flowers
category: gotcha
created_at: 2026-12-08T19:49:04Z
identity: eval-infra-20261208T194904-jay-flowers
tier: draft
as_of: "eval-infra@ae87d56a893a4353277597ffdd6aae4bbfc379c6"
---

Digest-equality signals over findings (e.g. eval-infra driver's identical_across_reps / round_one_digest) must define semantics for the empty-findings population before shipping: a clean-scenario council that correctly raises zero findings in every rep produces identical empty-list digests, so a 'settings did not reach the reviewers' warning fires on the healthy path for every multi-rep clean scenario. When adding an identity/digest signal, pin the empty-population case (clean key, zero findings, reps >= 2) with a dedicated aggregate-and-render test — seeded-population tests alone pass while the signal misfires.
