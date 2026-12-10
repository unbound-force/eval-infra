---
tag: eval-infra
author: jay-flowers
category: pattern
created_at: 2026-12-10T15:45:08Z
identity: eval-infra-20261210T154508-jay-flowers
tier: draft
as_of: "unbound-force/eval-infra@614c30c9cfa9b6da059d5c29f90b2be370b1051c"
---

e2e drivers whose exit-code contracts are documented as consumer-facing behavior should get their decision gates as tested driver functions, not as inline `bun -e`/bash snippets inside the script. In eval-infra, `.eval/run.sh` implements the AGENTS.md-documented "exits non-zero when a pass produces nothing to score or nothing to compare" through assert_scored and assert_comparable — both inline `bun -e` strings inside bash, invisible to bun test. Golden score fixtures (driver/__tests__/golden/) can pin the empty-variants and empty-comparison failure modes without running any eval: extract each gate into a small exported function over the report type, unit-test it against golden artifacts plus the two empty cases, and have the shell driver call the tested function.
