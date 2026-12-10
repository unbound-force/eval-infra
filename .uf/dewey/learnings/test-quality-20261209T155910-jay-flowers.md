---
tag: test-quality
author: jay-flowers
category: pattern
created_at: 2026-12-09T15:59:10Z
identity: test-quality-20261209T155910-jay-flowers
tier: draft
as_of: "eval-infra@8fca644ac6637c926e12a69180dea734d1d11395"
---

A test assertion is vacuous for its stated purpose when both the correct implementation and the failure mode it guards produce the same expected value. Example from eval-infra PR #33: asserting aggregate's identical_across_reps is false for [one valid run + one differently-digested excluded run] — the valid-run length gate returns false correctly, and an implementation that fails to filter excluded runs also returns false via the digest mismatch, so the assertion cannot detect the bug it names ("excluded runs do not count"). The fix pattern: beside every boundary case, add the discriminating case where correct and incorrect implementations diverge (two identical valid runs plus a differing excluded run → must be true). When writing an assertion that names a filtering/exclusion rule, ask which implementation would make it fail; if none, the assertion pins nothing.
