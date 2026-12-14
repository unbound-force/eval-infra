---
tag: test-quality
author: jay-flowers
category: pattern
created_at: 2026-12-14T15:19:57Z
identity: test-quality-20261214T151957-jay-flowers
tier: draft
as_of: "eval-infra@f31dcb11f6c7adbeab61cc4a2a42b453e3e4e950"
---

When adding a per-run derived measure to a comparison (eval-infra's blocking measure: per-rep hit severity ∈ {CRITICAL, HIGH}), a test helper that takes one uniform severity for all reps only exercises the all-or-nothing extremes. The motivating real-world degradation is per-rep variation — some reps block, some do not — and the flag/no-flag boundary (1/3 flagged vs 2/3 unflagged at a 0.95 clamped baseline rate) goes unexercised on the new measure even when the shared binomial machinery is tested elsewhere. Give the helper a per-rep severity array, or inject extra run rows with mixed severities, so the per-run tally conjunction is exercised within a single report.
