---
tag: eval-infra
author: jay-flowers
category: pattern
created_at: 2026-12-07T16:11:16Z
identity: eval-infra-20261207T161116-jay-flowers
tier: draft
as_of: "eval-infra@b6b6cbf67af6f75dc1abf2921ea3bf0ae6c40596"
---

In eval/measurement tooling, a variant's name must resolve to exactly one configuration regardless of invocation mode. eval-infra's run-eval.ts special-cased the profile named "baseline" by mode: `--profile baseline` (single mode) skipped the profile file's config_override ("unmodified config"), while `--profiles baseline,x` (matrix mode) applied it — so the same variant name ran different server configs, and the `score --baseline` comparison pooled single-mode scheduled runs (unmodified config) against matrix-mode branch runs (override applied), silently comparing different configurations under one variant name. Keep variant resolution mode-independent (one rule for when an override applies), and clear the injected config variable on every no-override path so ambient environment cannot masquerade as the control variant.
