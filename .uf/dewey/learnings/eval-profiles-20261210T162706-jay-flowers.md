---
tag: eval-profiles
author: jay-flowers
category: gotcha
created_at: 2026-12-10T16:27:06Z
identity: eval-profiles-20261210T162706-jay-flowers
tier: draft
as_of: "eval-infra@bf82e17a070211d6765d3681687e2c7f327d7f3e"
---

Fixing a config-suppression bug re-activates dormant config files, and the behavioral delta lives in files outside the diff. In eval-infra PR #33, two stacked suppressions hid profile overrides: run-eval's `args.profile !== "baseline"` guard skipped the default-named profile, and the SDK's createOpencodeServer overwrote OPENCODE_CONFIG_CONTENT with JSON.stringify({}) so even applied overrides never reached servers. Fixing both (applyProfileDecision + inlineConfig) meant every consumer running with the default profile name now applies a pre-existing profile file that had never executed (driver profiles/baseline.json's model+plugin pin). When reviving a dead config path: audit the files the default name resolves to in every lookup directory, confirm the activated content matches production shape (the pin matched the workflow's default model input), and document the activation where the flag itself is documented (the README row "always applied in single-profile mode"), because reviewers diffing only the code see a small change while consumers experience a config their profile files quietly carry.
