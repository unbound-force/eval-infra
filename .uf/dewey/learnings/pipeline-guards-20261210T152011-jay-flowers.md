---
tag: pipeline-guards
author: jay-flowers
category: gotcha
created_at: 2026-12-10T15:20:11Z
identity: pipeline-guards-20261210T152011-jay-flowers
tier: draft
as_of: "eval-infra@01fe83c1be649c5a6848abcaa03c41d3787f20bd"
---

A pipeline guard script that enforces pipeline value by grepping human-readable report prose couples orchestration to presentation: the next wording edit to the report renderer silently disables the guard while the script keeps passing — precisely the vacuous-run condition the guard exists to catch. The failure path is two-step and quiet: a rendering unit test pins the sentence, so the reworder updates that test's expectation, goes green, and never learns a shell script also greps the string. Assert on the machine-readable artifact written beside the prose instead (eval-infra's scores.json comparison.items.length rather than report.md's 'Nothing to compare' sentence), the way assert_scored already reads scores.json's variants.length.
