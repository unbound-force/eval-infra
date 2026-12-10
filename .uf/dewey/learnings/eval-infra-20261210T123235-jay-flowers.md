---
tag: eval-infra
author: jay-flowers
category: gotcha
created_at: 2026-12-10T12:32:35Z
identity: eval-infra-20261210T123235-jay-flowers
tier: draft
as_of: "eval-infra@3997b221c060679e1aa8c6d31523cc7d0a29e1f4"
---

Subprocesses spawned inside a test harness's environment-shiming window (eval-infra run-eval.ts's `withEnv(prepared.env, ...)` applies the fixture's stubs/ directory to the front of PATH) resolve commands from the shimmed PATH at spawn time. Driver-level preflight tooling (the plugin-deps pre-install spawning npm and opencode) must therefore either run with a PATH captured before the shim or hoist spawning out of the shimmed block; otherwise any scenario-supplied executable named `npm` or `opencode` both executes driver-side and can exit 0, marking the preflight as done while nothing happened — silently defeating the very fix the preflight implements (issue #51's runner OOM). Guard spawn results not just for exit status but for command resolution: a stub is a successful non-action.
