---
tag: documentation
author: jay-flowers
category: pattern
created_at: 2026-12-08T19:49:02Z
identity: documentation-20261208T194902-jay-flowers
tier: draft
as_of: "eval-infra@ae87d56a893a4353277597ffdd6aae4bbfc379c6"
---

In unbound-force/eval-infra, orchestration scripts under .eval/ (e.g. .eval/run.sh, the 4-pass baseline-vs-variant scenario driver) are invisible to readers unless AGENTS.md points at them: the project-structure map is where .eval entries are listed, and the scoring section is the natural place for a one-line reference to the end-to-end driver. New workflow scripts should land together with a pointer from the operating manual, or the workflow they automate stays undiscoverable.
