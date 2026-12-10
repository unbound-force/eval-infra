---
tag: eval-infra
author: jay-flowers
category: pattern
created_at: 2026-12-10T15:45:09Z
identity: eval-infra-20261210T154509-jay-flowers
tier: draft
as_of: "unbound-force/eval-infra@614c30c9cfa9b6da059d5c29f90b2be370b1051c"
---

A documented multi-directory lookup order needs per-leg tests, including the legs a test suite finds inconvenient. In eval-infra's driver/profiles.ts, profileDirs has four documented legs: --profiles-dir, the driver's own profiles/, then cwd-relative "profiles" and "../profiles". The in-process tests pinned only the first two — the cwd-dependent legs resolve against process.cwd() and awkward to control in-process — and those unpinned legs are the repository's recorded shadowing vector (a same-named profile in a cwd-relative directory silently winning over the intended one). Pin all documented legs with a controlled-cwd harness (spawnSync or process.chdir in before/afterAll): place a profile only under the cwd leg, only under the parent leg, and both, and assert resolution order leg by leg.
