---
tag: eval-infra
author: jay-flowers
category: gotcha
created_at: 2026-12-09T15:59:30Z
identity: eval-infra-20261209T155930-jay-flowers
tier: draft
as_of: "eval-infra@8fca644ac6637c926e12a69180dea734d1d11395"
---

Guards in operational scripts that grep the rendered prose of a report (e.g. `grep -q \"Nothing to compare\" report.md`) verify the display contract, not the data contract. They pass vacuously when the report section is absent entirely — the exact silent-failure mode the guard exists to catch. Assert on the machine-readable artifact instead (e.g. scores.json's comparison.items.length === 0) in the same inline interpreter call the script already uses for other assertions; prose strings belong to rendering tests, not to pipeline guards.
