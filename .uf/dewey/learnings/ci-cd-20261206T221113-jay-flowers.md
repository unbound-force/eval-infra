---
tag: ci-cd
author: jay-flowers
category: pattern
created_at: 2026-12-06T22:11:13Z
identity: ci-cd-20261206T221113-jay-flowers
tier: draft
as_of: "eval-infra@f95403c6d0103b82b9133fbae3c5c1f109da1273"
---

A SHA-pinning change is only sustainable when it ships the full maintenance triple at once: the 40-character commit SHA, a version comment verified accurate against the release tag (CI-002/CI-003 — Dependabot's github-actions ecosystem resolves a pinned uses: ref's current version from the trailing comment and rewrites both SHA and comment when proposing updates), and the dependabot.yml that keeps the pins current on a schedule. Without the third leg, accurate pins decay into manual re-resolve toil or rot silently; without the second, Dependabot's version resolution degrades. eval-infra's quick/pin-actions PR is the reference shape: 7 pre-flight-verified pins (tag match + latest-in-major) plus weekly Dependabot with a 1-day third-party release cooldown and own-org excludes.
