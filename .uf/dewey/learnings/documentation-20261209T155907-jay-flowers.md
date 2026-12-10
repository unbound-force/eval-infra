---
tag: documentation
author: jay-flowers
category: gotcha
created_at: 2026-12-09T15:59:07Z
identity: documentation-20261209T155907-jay-flowers
tier: draft
as_of: "eval-infra@8fca644ac6637c926e12a69180dea734d1d11395"
---

In eval-infra's multi-command driver, `--baseline` names two different contracts: `run-eval` takes a single baseline.json file (cost/quality regression gate) while `score` takes repeatable score directories (pooled variant comparison, PR #33). The same flag name with different semantics across sibling commands is a documentation hazard — before adding a flag to one command, check the other commands' flag vocabulary and either pick an unused name or cross-reference the distinction wherever either flag is documented.
