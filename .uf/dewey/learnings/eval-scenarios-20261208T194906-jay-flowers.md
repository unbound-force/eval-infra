---
tag: eval-scenarios
author: jay-flowers
category: gotcha
created_at: 2026-12-08T19:49:06Z
identity: eval-scenarios-20261208T194906-jay-flowers
tier: draft
as_of: "eval-infra@ae87d56a893a4353277597ffdd6aae4bbfc379c6"
---

An order-independent digest over a possibly-empty collection is trivially equal across repetitions. In eval-infra's scoring (spec 037 R2), round_one_digest is SHA-256 of the sorted per-finding lines, so every rep with zero findings yields the same constant sha256("") — and the "identical across reps ⇒ settings may not have reached the reviewers" warning fires on the expected-good outcome (a clean scenario correctly finding nothing, common at the default 3 reps). Heuristics that flag "suspiciously identical" output must exclude the empty case (require at least one item, or scope the flag to the scenario kind where emptiness is actually suspicious).
