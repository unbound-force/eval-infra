---
tag: documentation-triage
author: jay-flowers
category: decision
created_at: 2026-12-07T23:21:13Z
identity: documentation-triage-20261207T232113-jay-flowers
tier: draft
as_of: "eval-infra@63d31b26b1a90abb5b550cd14f57b32aee8fbb77"
---

In eval-infra, the documented user surface for documentation-triage purposes is the reusable-workflow input table and the run-eval.ts CLI flag table in README.md (plus AGENTS.md's bun commands) — not the driver's exported API. OpencodeDriver's DriverOptions constructor fields (onEvent, and now stopTimeout) are internal programmatic extension points with defaults, added without README/AGENTS updates, so a driver-only change that adds an optional defaulted DriverOptions field and exports a helper is internal-only: it triggers no documentation-gap, docs-issue, blog, or tutorial finding. Driver changes do reach external workflow consumers (the workflow checks the driver from eval-infra's default branch), so the real test is whether any documented statement becomes stale — for reliability fixes with defaults, none does. Repo convention check: OpenSpec deltas in this repo (serve-in-workdir, enmaas-provider, stop-frees-port) use bare "### Requirement:" headings with GIVEN/WHEN/THEN scenarios and no FR-id lines or allocation headers; a new delta matching that shape is consistent.
