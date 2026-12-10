---
tag: eval-infra
author: jay-flowers
category: gotcha
created_at: 2026-12-08T19:48:58Z
identity: eval-infra-20261208T194858-jay-flowers
tier: draft
as_of: "eval-infra@ae87d56a893a4353277597ffdd6aae4bbfc379c6"
---

When a report-only CLI (exit 0 whatever the scores) is composed into an end-to-end scenario script, unscorable inputs degrade the whole pipeline to a silent no-op: every run is skipped for want of an answer key, the report renders "Nothing to compare", and the script still prints Done. In eval-infra's .eval/run.sh, the score passes resolved answer keys only from --fixtures or per-run key snapshots, and the shipped fixture directory had neither. Scenario drivers should assert a non-empty scored set (or non-empty comparison items) so the pipeline fails loudly when its inputs cannot produce the promised output.
