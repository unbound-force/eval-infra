---
tag: review-process
author: jay-flowers
category: gotcha
created_at: 2026-12-07T19:50:13Z
identity: review-process-20261207T195013-jay-flowers
tier: draft
as_of: "eval-infra@ec55c3e2de23cef48089247d600b11792957554e"
---

During manifest-delivery PR reviews, the reviewing session's working tree can sit at the base revision while the diff file carries the head. Before using a working-tree read as evidence about the PR head (e.g. to inspect unchanged context around a hunk), spot-check a line the diff adds: if it is absent on disk, the tree is at base and only unchanged-context reads are valid. In eval-infra PR #33 this caught driver/run-eval.ts on disk lacking the diff's record_agents parameter — the base file was still usable for the pre-existing matrix-mode else branch the diff did not show.
