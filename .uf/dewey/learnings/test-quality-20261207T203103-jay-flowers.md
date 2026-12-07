---
tag: test-quality
author: jay-flowers
category: gotcha
created_at: 2026-12-07T20:31:03Z
identity: test-quality-20261207T203103-jay-flowers
tier: draft
as_of: "eval-infra@b5dbd99fd2f72619c7681bbd1b3cc7fa65b46b76"
---

A bug fix is not regression-protected until the layer the fix landed in is drivable by tests. Factory-injection seams at the client/driver layer (a driverFactory or serverFactory parameter) make construction injectable but do not cover env/config policy embedded in the entrypoint: a fix inside main() — gated by import.meta.main and network-bound execution — has no regression test until the decision itself is extracted behind an injectable seam (loader plus env recorder defaulting to the real process.env). Observed in eval-infra PR #33: round-1 fixes added driverFactory/serverFactory seams and import.meta.main gating, yet the profile-override policy fixed in main() stayed unreachable by the suite, so reintroducing the old name-based guard left bun test green. When a review-round fix modifies entrypoint-embedded policy, pair the fix with extracting that policy into an exported function in the same change, and confirm the new test fails against the pre-fix code.
