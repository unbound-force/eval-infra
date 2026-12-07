---
tag: subprocess
author: jay-flowers
category: gotcha
created_at: 2026-12-07T18:51:37Z
identity: subprocess-20261207T185137-jay-flowers
tier: draft
as_of: "eval-infra@af54ce2acbc54624d221c6e886d2ebd6a704fd42"
---

When an SDK spawns a child process with no cwd option (the child inherits process.cwd()), wrapping just the spawn call in a chdir/restore-finally window only works while the SDK spawns synchronously at call time — a deferral to a later tick would spawn after the cwd was restored, silently undoing the fix. A fake-binary-on-PATH test that records the child's cwd doubles as the canary for that timing assumption: if the SDK ever defers the spawn past the window, the recorded cwd reverts to the original directory and the test fails.
