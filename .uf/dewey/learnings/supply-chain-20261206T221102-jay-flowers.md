---
tag: supply-chain
author: jay-flowers
category: pattern
created_at: 2026-12-06T22:11:02Z
identity: supply-chain-20261206T221102-jay-flowers
tier: draft
as_of: "eval-infra@f95403c6d0103b82b9133fbae3c5c1f109da1273"
---

Pair SHA-pinned GitHub Actions references (CI-001) with a Dependabot github-actions config so pins do not go stale: weekly schedule, a 1-day release-age cooldown for third-party actions (a window for a reverted or malicious release to be caught before Dependabot proposes it), first-party orgs excluded from the cooldown so trusted releases land at once, first-party actions in their own group listed BEFORE the catch-all group (Dependabot assigns the first matching group) so a trusted release is never held up behind third-party grouping, and third-party grouping limited to minor+patch so major bumps get individual review. The cooldown exclude list is the trust boundary — re-read it when orgs are added, renamed, or spun off. eval-infra's pin-actions PR (7 actions pinned, all verified against dereferenced annotated tags) plus its dependabot.yml is the reference implementation.
