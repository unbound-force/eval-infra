---
tag: eval-infra
author: jay-flowers
category: pattern
created_at: 2026-12-10T16:27:09Z
identity: eval-infra-20261210T162709-jay-flowers
tier: draft
as_of: "eval-infra@bf82e17a070211d6765d3681687e2c7f327d7f3e"
---

When a tool is contractually exit-0 (like `score`, which exits 0 whatever the scores and 2 only on bad input), any wrapper script that must detect a broken pipeline needs its own non-vacuous gates asserted on the machine-readable artifact, never on rendered prose. .eval/run.sh gates each pass with assert_scored (scores.json .variants non-empty) and assert_comparable (scores.json .comparison.items non-empty); the comment records why: comparisonTable() could reword "Nothing to compare" and a grep of report.md would rot silently. This prevents the vacuous-green failure mode where every run is skipped and an empty report still exits 0.
