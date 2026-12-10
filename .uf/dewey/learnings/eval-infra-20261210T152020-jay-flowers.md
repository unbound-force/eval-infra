---
tag: eval-infra
author: jay-flowers
category: pattern
created_at: 2026-12-10T15:20:20Z
identity: eval-infra-20261210T152020-jay-flowers
tier: draft
as_of: "eval-infra@01fe83c1be649c5a6848abcaa03c41d3787f20bd"
---

A pipeline driver's emptiness/vacuity assertions should consume the structured artifact, not grep rendered prose. In eval-infra's .eval/run.sh, the comparison guard matched the literal string "Nothing to compare" in report.md while scores.json — parsed by the same script two lines earlier — carries the machine-readable comparison.items array the phrase describes. Rendered phrases are presentation copy: rewording the template or the phrase appearing in unrelated prose silently breaks or false-trips the gate. Rule: when a JSON field and a rendered string describe the same condition, gate on the JSON field; strings rendered for humans are not a data contract.
