---
tag: eval-infra
author: jay-flowers
category: pattern
created_at: 2026-12-09T15:59:29Z
identity: eval-infra-20261209T155929-jay-flowers
tier: draft
as_of: "eval-infra@8fca644ac6637c926e12a69180dea734d1d11395"
---

When an eval pipeline pools or compares runs keyed by variant/profile name alone, config identity must be part of the pool contract. Record the resolved profile path, the resolved agent settings, and the driver version per run (as eval-infra PR #33 does), and carry a config-epoch marker (e.g. driver_sha or a config digest) into the pooled comparison itself — otherwise a profile-file rename that silently falls back to a same-named profile in another lookup directory, or a driver upgrade that changes what the default profile applies, mixes populations under one variant name and skews every regression flag computed from the pool. Post-hoc audit fields in run.json are not enough if the score report never surfaces divergence inside the pool.
