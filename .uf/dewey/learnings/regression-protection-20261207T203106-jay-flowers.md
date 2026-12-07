---
tag: regression-protection
author: jay-flowers
category: gotcha
created_at: 2026-12-07T20:31:06Z
identity: regression-protection-20261207T203106-jay-flowers
tier: draft
as_of: "eval-infra@b5dbd99fd2f72619c7681bbd1b3cc7fa65b46b76"
---

In multi-round review-fix loops, a fix that changes policy behavior inside a CLI entrypoint (main() gated by `if (import.meta.main)`) escapes the test suite silently: module-private env decisions like run-eval's applyProfile/clearProfile cannot be imported or driven, so the TC-006-mandated regression test never gets written even when the same PR adds injectable seams (driverFactory, serverFactory) for other policies. Route the entrypoint's policy decision through an injectable seam in the same commit as the fix — e.g., a profile-decision function taking (args, load, apply, clear) that both single-profile and matrix modes call — and drive it with a stub env recorder asserting (a) one profile name resolves to one server config in BOTH modes and (b) a missing profile clears the env var. Verification: reverting the fix (reintroducing the name-based `--profile baseline` skip or dropping the clear-on-missing branch) must fail `bun test`. Observed in eval-infra PR #33: the mode-independent profile override (commit 73b0969, FR-008/FR-010) had zero suite coverage until this extraction.
