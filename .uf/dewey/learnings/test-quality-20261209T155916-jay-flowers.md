---
tag: test-quality
author: jay-flowers
category: gotcha
created_at: 2026-12-09T15:59:16Z
identity: test-quality-20261209T155916-jay-flowers
tier: draft
as_of: "eval-infra@8fca644ac6637c926e12a69180dea734d1d11395"
---

Source-scan wiring-guard tests (reading a module's own source and asserting on call-site regex counts or literal code fragments like source.includes('!== "baseline"')) are brittle in both directions: harmless refactors (renaming, reshaping an argument like profile?.record_agents ?? null into an equivalent ternary) fail the test without any behavior change, while formatting-only changes (quote style, spacing) let a real regression evade the literal check. The regex count also counts the function's own declaration and any comments mentioning the name. When a wiring decision inside main() cannot be reached by an injected seam, prefer a subprocess-level behavioral test of the CLI contract (spawn the entrypoint, assert exit code and stderr/output artifacts like run.json contents) — the same PR's --profiles-dir exit-2 subprocess test is the pattern to copy. If a source scan is kept as a cheap tripwire, pair it with a behavioral test covering the same regression so the scan is never the only guard.
