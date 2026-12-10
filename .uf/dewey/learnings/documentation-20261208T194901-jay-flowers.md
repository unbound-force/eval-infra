---
tag: documentation
author: jay-flowers
category: gotcha
created_at: 2026-12-08T19:49:01Z
identity: documentation-20261208T194901-jay-flowers
tier: draft
as_of: "eval-infra@ae87d56a893a4353277597ffdd6aae4bbfc379c6"
---

In unbound-force/eval-infra, README.md carries two parallel reference tables that must move together: the reusable-workflow input table (section "Call the reusable workflow") and the local run-eval options table (section "Run it locally"). The 037-US2 pooled-baseline change added the profiles-dir workflow input and the --profiles-dir CLI flag but updated only the options table, leaving consumers unable to discover the workflow input. When a change touches both .github/workflows/reusable_opencode_eval.yml inputs and driver CLI flags, review both README tables for rows.
