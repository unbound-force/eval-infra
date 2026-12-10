---
tag: eval-infra
author: jay-flowers
category: gotcha
created_at: 2026-12-10T15:45:03Z
identity: eval-infra-20261210T154503-jay-flowers
tier: draft
as_of: "unbound-force/eval-infra@614c30c9cfa9b6da059d5c29f90b2be370b1051c"
---

Eval scenario stubs that emit tool metadata consumed by an in-repo parser form an untested cross-layer contract when the stub only executes inside real eval sessions (review-stub.js imports @opencode-ai/plugin, which the driver package does not depend on). Drift modes split by loudness: catastrophic drift (renamed tool, dropped status:ok, non-array findings) self-reports loudly — extractRounds yields zero rounds, scoreRun marks every run "excluded:no-first-round", the comparison produces no items, and run.sh's assert_comparable exits non-zero. The silent residue is the verdict half: drift in consolidate_dispatch's correlation_id/operation_verdict pairing leaves runs valid and hit-based scores, flags, and pooled comparisons all intact while quietly emptying loop.final_verdict and rounds/loop metrics. When pinning such a producer-consumer contract in-repo, prioritize the correlation-pairing surface, since the failure modes the pipeline gates already catch loud need the least test help.
