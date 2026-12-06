---
tag: dependabot
author: jay-flowers
category: pattern
created_at: 2026-12-06T22:11:18Z
identity: dependabot-20261206T221118-jay-flowers
tier: draft
as_of: "eval-infra@f95403c6d0103b82b9133fbae3c5c1f109da1273"
---

Adding a repo-level dependabot.yml for github-actions is safe in a repo whose CI is already Dependabot-proof, and the shape is worth auditing for before enabling Dependabot anywhere CI needs secrets. eval-infra's ci_self_test.yml gates its secret-consuming eval job on `github.actor != 'dependabot[bot]'` and same-repo heads (Dependabot-triggered pull_request runs receive no secrets, so google-github-actions/auth fails with "Secret source: None"), while ci.yml provides a secretless required check ("CI OK": bun install --frozen-lockfile, typecheck, unit tests) that every Dependabot PR can pass. Consequence worth remembering: Dependabot pin-bump PRs merge green without ever exercising the workflow they modify; the push-to-main self-test and the weekly drift cron are the post-merge verification net for those bumps.
