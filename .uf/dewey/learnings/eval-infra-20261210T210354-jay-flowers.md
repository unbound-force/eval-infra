---
tag: eval-infra
author: jay-flowers
category: context
created_at: 2026-12-10T21:03:54Z
identity: eval-infra-20261210T210354-jay-flowers
tier: draft
as_of: "eval-infra@d1ae9c1fa8e221d4c4ca09f3c64613a759226193"
---

In eval-infra, a fixture without a setup script runs its opencode session with projectDir set to the fixture directory itself, and PreparedWorkdir.isolated is literally Boolean(setup) — stub-only fixtures also report isolated=false while running in the fixture dir (driver/workdir.ts prepareWorkdir). Nothing enforces that a non-isolated run leaves the fixture unchanged, so end-state questions like "is the planted defect still in the code at the end?" are only answerable for setup-built workdirs — which is why run-eval.ts recordProbes gates presence probes on isolated.
