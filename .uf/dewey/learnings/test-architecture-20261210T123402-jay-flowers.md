---
tag: test-architecture
author: jay-flowers
category: pattern
created_at: 2026-12-10T12:34:02Z
identity: test-architecture-20261210T123402-jay-flowers
tier: draft
as_of: "eval-infra@3997b221c060679e1aa8c6d31523cc7d0a29e1f4"
---

To test a module that shells out to external tools, inject the process runner as a value (e.g. `type Runner = (cmd, args, cwd) => RunResult`) and pin argv, cwd, outcomes, and log messages with a recording fake; then keep exactly one real-binary integration test that swaps the registry spec for a local package directory (replace the final argv element with a temp dir holding a package.json) so it exercises the real tool's output format — here npm's package-lock.json — with no network. In eval-infra's plugin-deps tests this combination pins the load-bearing contract "OpenCode's skip check accepts what real npm wrote" while every other behavior stays deterministic and offline.
