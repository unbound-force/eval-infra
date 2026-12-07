---
tag: ci-cd
author: jay-flowers
category: pattern
created_at: 2026-12-07T19:03:27Z
identity: ci-cd-20261207T190327-jay-flowers
tier: draft
as_of: "eval-infra@af54ce2acbc54624d221c6e886d2ebd6a704fd42"
---

Acceptance-critical validation logic embedded inline in a GitHub Actions `run:` block is invisible to the repository's test suite, so spec'd failure scenarios lose regression protection: reviewers must build synthetic replicas of the step to verify them (eval-infra PR #50's pre-flight did exactly this), and future workflow edits can silently break spec'd MUSTs that actionlint cannot see. When a workflow step implements spec'd validation semantics, ship the logic as a script from the workflow's own repository checkout — the workflow's sparse checkout of its own repo makes the script available version-locked at the same SHA — and parameterize its output destinations so the repo's test runner (e.g. `bun test`) can exercise each spec scenario. unbound-force's `.eval/lib/key-from-opencode-config.sh` is the reference shape. Trust note: the caller's checkout is untrusted in a reusable workflow, so the script must come from the workflow's own repo checkout, never from the caller's repository.
