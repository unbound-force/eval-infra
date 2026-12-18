---
tag: eval-fixtures
author: jay-flowers
category: pattern
created_at: 2026-12-18T23:18:02Z
identity: eval-fixtures-20261218T231802-jay-flowers
tier: draft
as_of: "eval-infra@eae224f7fa0c43c1e0592b5935508647a8129c7f"
---

When an eval fixture reproduces a bug whose fix lands in another repository, pair the red fixture with a control that varies exactly one variable and passes today: the control proves the harness itself is sound, the main fixture's machine-checked assertions pin the bug so the upstream fix flips them green, and the delta between the two runs' measures quantifies the bug's cost. In eval-infra's uf-pipeline fixtures, the controls wrap the main setup with a single env var (EVAL_CI_SECONDS=60, EVAL_STORM_THRESHOLD=10, EVAL_LATEST_VERDICT=APPROVE) and symlink shared answers/stubs, so fixture and control cannot drift apart.
