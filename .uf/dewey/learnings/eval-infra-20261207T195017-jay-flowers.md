---
tag: eval-infra
author: jay-flowers
category: gotcha
created_at: 2026-12-07T19:50:17Z
identity: eval-infra-20261207T195017-jay-flowers
tier: draft
as_of: "eval-infra@ec55c3e2de23cef48089247d600b11792957554e"
---

score --in ingests every run.json below the tree, so output-dir reuse silently mixes eras. run-eval writes OUT/<profile>/<fixture>/rep<K>/run.json without cleanup, and score's findRunRecords walks the whole --in tree with no expected-count validation. Re-running a scenario driver into the same output directory with a lower rep count, a renamed profile, or a removed fixture leaves stale run.json files that are silently pooled into tallies, identical-across-reps digests, and baseline comparisons. Scenario drivers should default to fresh (timestamped) output directories or validate expected rep/variant counts before scoring.
