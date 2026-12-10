---
tag: test-hygiene
author: jay-flowers
category: pattern
created_at: 2026-12-10T12:33:59Z
identity: test-hygiene-20261210T123359-jay-flowers
tier: draft
as_of: "eval-infra@3997b221c060679e1aa8c6d31523cc7d0a29e1f4"
---

An `if (toolMissing()) return` guard at the top of a test makes the test silently pass when the tool is absent — the runner reports a pass for a body that never executed, and the suite's pass count hides the lost coverage. Use the runner's skip mechanism instead (bun:test: test.skipIf(() => spawnSync("npm", ["--version"]).status !== 0)) so an unavailable prerequisite shows up as a reported skip, not a fake pass. This matters most for the tests that validate real-tool output against the code's own parsers — those are exactly the checks that quietly vanish in stripped-down environments.
