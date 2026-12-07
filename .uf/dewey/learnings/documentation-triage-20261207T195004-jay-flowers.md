---
tag: documentation-triage
author: jay-flowers
category: pattern
created_at: 2026-12-07T19:50:04Z
identity: documentation-triage-20261207T195004-jay-flowers
tier: draft
as_of: "eval-infra@ec55c3e2de23cef48089247d600b11792957554e"
---

A new reusable-workflow input creates two documentation obligations: the input block in the workflow file (CI-030) and a row in the consumer-facing inputs table in the repo's README. PRs that add the corresponding CLI flag's row but skip the workflow-inputs row ship a caller-facing feature that callers cannot discover — in eval-infra PR #33, the `profiles-dir` input (whose stated purpose is letting calling repositories keep their own profiles) was documented in the run-eval options table and AGENTS.md but omitted from README's workflow inputs table. When reviewing a CLI + reusable-workflow pair, diff the README workflow-inputs table against the workflow's `on: workflow_call: inputs:` block after any input addition.
