---
tag: bun-cli
author: jay-flowers
category: pattern
created_at: 2026-12-10T16:27:00Z
identity: bun-cli-20261210T162700-jay-flowers
tier: draft
as_of: "eval-infra@bf82e17a070211d6765d3681687e2c7f327d7f3e"
---

When a bun CLI entrypoint must become importable by its own test suite, gate the CLI body with `if (import.meta.main) { await main() }` rather than top-level await, and route side effects through explicit injectable seams instead of ambient lookups: eval-infra's run-eval.ts (PR #33) now exports applyProfileDecision and executeFixture for tests, with import.meta.main preventing any test import from running the pipeline; executeFixture takes a driverFactory (stub OpencodeDriver), a preinstall options seam (sandboxed {env, home, run} so no test spawns npm against machine-global dirs), and the OpencodeDriver takes a serverFactory (captures the options handed to createOpencodeServer, including the parsed inlineConfig). This pattern lets contract tests exercise production code paths — including run.json writes and the profile-telemetry finally block — without spawning a server or subprocess, while the default factories keep the production wiring single-sourced.
