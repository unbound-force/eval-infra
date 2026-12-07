---
tag: test-patterns
author: jay-flowers
category: pattern
created_at: 2026-12-07T18:51:36Z
identity: test-patterns-20261207T185136-jay-flowers
tier: draft
as_of: "eval-infra@af54ce2acbc54624d221c6e886d2ebd6a704fd42"
---

Asserting a spawned child's working directory: put a fake <binary> on PATH (via an env-override helper) that writes `pwd` to a record file before doing anything else, and compare realpathSync(recorded) to realpathSync(expected) — on macOS, tmpdir() is a symlink (/var/folders → /private/var/folders), so raw string equality of cwd values is flaky while realpath-paired comparison is stable. Writing the record before the readiness echo, and swallowing the parent's expected startup rejection, decouples the test from the SDK's readiness-output parsing: it pins only the spawn-cwd contract and keeps passing through SDK readiness-format changes.
