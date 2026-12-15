---
tag: documentation
author: jay-flowers
category: gotcha
created_at: 2026-12-15T19:33:28Z
identity: documentation-20261215T193328-jay-flowers
tier: draft
as_of: "eval-infra@c4feaec75854ddf97ea90db2b4cee637c843e213"
---

In eval-infra, PR #126 made the score report's seeded table render `expected_blocking_recall` under the column header "Blocking recall" while `blocking_recall` renders under "Blocking, all defects" — the display name that reads like a field's name belongs to the other field. The report legend defines both columns semantically but names neither JSON field, and AGENTS.md's scoring paragraph carries the only field-name mapping, so a reader correlating report.md with scores.json can plausibly map "Blocking recall" to `blocking_recall` and invert the two measures. When a new measure takes over an existing display name, carry the JSON field names into the report legend (and keep the operating-manual mapping) so report-to-JSON correlation stays unambiguous.
