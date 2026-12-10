---
tag: ci-security
author: jay-flowers
category: pattern
created_at: 2026-12-08T19:26:57Z
identity: ci-security-20261208T192657-jay-flowers
tier: draft
as_of: "eval-infra@e5687b3f760986f6840dc6e84374ebf125c40898"
---

When a CI step must parse a JSONC config (comments, trailing commas) but the rest of the pipeline only handles strict JSON, reuse the already-installed bun toolchain instead of adding a dependency: pipe the config through stdin (never argv) into `bun -e 'process.stdout.write(JSON.stringify(Bun.JSONC.parse(await Bun.stdin.text())))'` and capture stdout via command substitution. This keeps the secret out of process arguments and logs, gives a single fail-fast branch on parse errors (redirect the tool's stderr to /dev/null since parse errors quote the offending text), and avoids introducing a new supply-chain dependency for a job that already installs bun.
