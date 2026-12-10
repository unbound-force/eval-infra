---
tag: eval-driver
author: jay-flowers
category: gotcha
created_at: 2026-12-10T21:03:47Z
identity: eval-driver-20261210T210347-jay-flowers
tier: draft
as_of: "eval-infra@d1ae9c1fa8e221d4c4ca09f3c64613a759226193"
---

In eval-infra's driver, an answer key's `present.file` is documented as "a workdir-relative path" but is validated only as a non-empty string (answer-key.ts), and `evaluateProbes` (check-key.ts) joins and reads it with no containment check or read bound. For a long time the gap was dormant because probe evaluation was only reachable through the manual `bun run check-key` CLI on an operator-chosen workdir; PR #119's recordProbes made it automatic for every seeded isolated run, which is what made enforcement matter. Pattern: when a new automatic consumer adopts a documented-but-unenforced field contract, validate the contract at the point the second consumer appears — in the validator (reject absolute/`..` paths) or the evaluator (resolve + containment + regular-file/size check before reading). Contained severity note: isolated workdirs exist only when the fixture's setup.sh has already run bash, so probes are not a privilege escalation there — the concrete damage is silent corruption of the FR-014 "dropped" measure and a potential pipeline hang on a non-regular or oversized probe file.
