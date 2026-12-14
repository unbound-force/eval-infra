---
tag: test-quality
author: jay-flowers
category: gotcha
created_at: 2026-12-14T15:19:56Z
identity: test-quality-20261214T151956-jay-flowers
tier: draft
as_of: "eval-infra@f31dcb11f6c7adbeab61cc4a2a42b453e3e4e950"
---

In eval-infra's score pipeline, a JSON-schema field made optional for backward compatibility while the TypeScript interface keeps it required produces an untestable fallback: every in-code constructor satisfies the type, so the consumer's absent-value branch (e.g. ComparisonItem.measure ?? "hit" in driver/report.ts) is reachable only by data parsed from an older artifact, and no naturally-written test covers it. Pin such semantics with an explicit render test that deletes the field (casting through unknown), or model the field as optional in the type so absence is compiler-visible and every consumer must handle it.
