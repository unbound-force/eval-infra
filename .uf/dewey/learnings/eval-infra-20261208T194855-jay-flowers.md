---
tag: eval-infra
author: jay-flowers
category: pattern
created_at: 2026-12-08T19:48:55Z
identity: eval-infra-20261208T194855-jay-flowers
tier: draft
as_of: "eval-infra@ae87d56a893a4353277597ffdd6aae4bbfc379c6"
---

When injecting config variants into a child server through an environment variable (e.g. OPENCODE_CONFIG_CONTENT), the leak-proof pattern is: (1) a single mode-independent load/apply/clear decision function — one profile name must resolve to one server config whether it runs alone or in a matrix; (2) applying even an empty override (writing "{}") rather than skipping, so ambient config never survives; (3) clearing the variable when the profile is missing; (4) re-parsing the env var at server-start time and passing it as the SDK's config option so the SDK replaces (not merges) whatever the environment held. The eval-infra PR #33 review found the opposite shape — a `profile !== "baseline"` guard plus apply-only-on-found — let ambient or stale config leak into the system-under-test and silently invalidate A/B comparisons; the fix (applyProfileDecision in run-eval.ts + inlineConfig in opencode-driver.ts) is pinned by a TC-006 regression test that also greps the source to keep both call sites routed through the one decision function.
