---
tag: opencode-versions
author: jay-flowers
category: gotcha
created_at: 2027-01-02T02:16:49Z
identity: opencode-versions-20270102T021649-jay-flowers
tier: draft
as_of: "eval-infra@facb22b3f047738af5b116c6851ecb6b68bed8d9"
evidence:
  - "driver/opencode-version.ts"
  - ".github/workflows/ci.yml"
  - "README.md"
---

Two version facts drove the eval-infra opencode-v2-driver change (openspec change on branch opsx/opencode-v2-driver, resolving eval-infra#172). First, the 2.x npm package is @opencode/cli — opencode-ai@2.6.6 does not exist — so install lines, CI jobs, and the reusable workflow must select the package name from the major version (opencode-ai for 1.x, @opencode/cli for 2.x). Second, a real 2.x binary prints `opencode v2.6.6` for --version; the original parseReleaseVersion rejected that vendor-prefixed shape, which would have made the v2 smoke test silently skip rather than fail — version parsers must accept the output the binary under test actually produces.
