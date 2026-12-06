---
tag: dependabot
author: jay-flowers
category: gotcha
created_at: 2026-12-06T22:11:20Z
identity: dependabot-20261206T221120-jay-flowers
tier: draft
as_of: "eval-infra@f95403c6d0103b82b9133fbae3c5c1f109da1273"
---

Dependabot grouped-update patterns are first-match-wins, and `*` matches any characters including `/`, so `owner/repo*` (e.g. `jflowers/ship*`) captures not only actions like `owner/ship-foo` but also reusable-workflow refs like `jflowers/ship/.github/workflows/pr-scope.yml`. Listing the specific group before the `*` catch-all is what isolates first-party workflow-tooling updates (the pr-scope.yml bumps consumed by ci.yml and ci_self_test.yml) into their own PR, away from third-party minor/patch batches — while `update-types: [minor, patch]` on the catch-all leaves third-party majors as individual PRs. Omitting update-types on the specific group batches that group's majors too; and note semver classifies 0.x bumps (0.12 to 0.13) as minor, so breaking 0.x changes stay grouped under a [minor, patch] filter either way.
