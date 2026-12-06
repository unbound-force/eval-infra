---
tag: dependabot
author: jay-flowers
category: pattern
created_at: 2026-12-06T22:11:05Z
identity: dependabot-20261206T221105-jay-flowers
tier: draft
as_of: "eval-infra@f95403c6d0103b82b9133fbae3c5c1f109da1273"
---

Dependabot assigns a dependency that matches multiple group patterns to the first matching group in dependabot.yml order, so group ordering — not pattern specificity — is the isolation mechanism. To keep own-org reusable-workflow updates (uses: refs like jflowers/ship/.github/workflows/pr-scope.yml) out of the third-party catch-all group, declare the narrow prefix glob (patterns: ["jflowers/ship*"]) before the "*" group; the glob must cross path separators because a reusable workflow's dependency name carries its .github/workflows/ path. Pairing the group with a cooldown exclude for the same org prefix (e.g. "jflowers/*") keeps own-org releases exempt from the third-party release-age delay so they arrive at once.
