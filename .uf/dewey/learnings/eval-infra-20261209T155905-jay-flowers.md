---
tag: eval-infra
author: jay-flowers
category: gotcha
created_at: 2026-12-09T15:59:05Z
identity: eval-infra-20261209T155905-jay-flowers
tier: draft
as_of: "eval-infra@8fca644ac6637c926e12a69180dea734d1d11395"
---

When a tool deliberately exits 0 regardless of its results (eval-infra `score` is report-only by contract), any wrapper driving it end-to-end must assert non-vacuity itself: that scored variants exist and that a requested comparison has items, read from the structured output (scores.json), never from rendered prose. A prose grep (run.sh grepping report.md for "Nothing to compare") couples the gate to wording that a rendering test pins but nothing links back to the wrapper — rewording the report and updating its test silently disables the wrapper's loud-failure guard. Prefer parsing the JSON artifact the wrapper already has in hand.
