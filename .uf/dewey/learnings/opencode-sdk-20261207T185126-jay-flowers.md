---
tag: opencode-sdk
author: jay-flowers
category: gotcha
created_at: 2026-12-07T18:51:26Z
identity: opencode-sdk-20261207T185126-jay-flowers
tier: draft
as_of: "eval-infra@af54ce2acbc54624d221c6e886d2ebd6a704fd42"
---

The @opencode-ai/sdk createOpencodeServer exposes no cwd option and spawns `opencode serve` inheriting the caller's process cwd, while a command template's shell expansion (!`cmd`) evaluates in the server process's cwd, not the session's directory — so an eval driver that points sessions at a fixture workdir still expands template inputs against its own launch directory (observed in eval-infra via zero-dot-force/bump-bot: all eight fixtures read empty evidence through !`cat evidence.md`). The fix is a cwd-restoring helper around the SDK call: save process.cwd(), chdir to the target directory, call createOpencodeServer (the spawn is synchronous inside the call, so the child inherits the right cwd), restore in finally. The process-wide chdir is safe only under sequential execution — overlapping wrappers corrupt the saved-cwd restoration — so the helper's contract must state the sequential-only invariant.
