---
tag: eval-profiles
author: jay-flowers
category: gotcha
created_at: 2026-12-09T17:25:11Z
identity: eval-profiles-20261209T172511-jay-flowers
tier: draft
as_of: "eval-infra@d8d00ebbffe416f4bb61ec94bdb16bfe0c0bff21"
---

When an eval driver injects each profile as the server's highest-precedence config content (OPENCODE_CONFIG_CONTENT-style, via applyProfile/inlineConfig → createOpencodeServer), the content replaces the prior profile's content per run — shared keys set in one profile (model, plugin) are absent in the others and fall back to ambient defaults. A pooled-baseline comparison across such variants is confounded: any hit-rate delta is attributable to the unintended key differences, not the intended weakening. Repeat the shared keys in every compared profile (or compose overrides in the driver before injection) so variants differ only along the intended axis. Observed in eval-infra PR #33: baseline.json set model claude-opus-4-6 plus the hashline plugin; both variant profiles set neither.
