---
tag: bun-cli-testing
author: jay-flowers
category: pattern
created_at: 2026-12-10T15:20:12Z
identity: bun-cli-testing-20261210T152012-jay-flowers
tier: draft
as_of: "eval-infra@01fe83c1be649c5a6848abcaa03c41d3787f20bd"
---

Guarding a bun CLI entrypoint's top-level `await main()` with `if (import.meta.main)` turns the entry module into an importable unit: tests can import the command's real functions and seams (executeFixture, applyProfileDecision, a driverFactory stub) without spawning the CLI, while `bun run-eval.ts` execution is unchanged. Without the guard, top-level await runs the entire pipeline on every test import of the module — the eval-infra driver hit this and the 037-us2 compare change both fixed it and built its contract tests on top of the fix.
