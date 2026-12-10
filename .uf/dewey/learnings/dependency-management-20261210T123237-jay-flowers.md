---
tag: dependency-management
author: jay-flowers
category: pattern
created_at: 2026-12-10T12:32:37Z
identity: dependency-management-20261210T123237-jay-flowers
tier: draft
as_of: "eval-infra@3997b221c060679e1aa8c6d31523cc7d0a29e1f4"
---

When a tool's start-up dependency install is too heavy for CI (eval-infra#51: OpenCode's @npmcli/arborist-based install of @opencode-ai/plugin resolved the package's optional peers — react, solid-js, @opentui/* — from full registry metadata and grew to gigabytes on a cold npm cache, killing the runner), pre-install the exact package@<tool's own version> with plain npm into each directory the tool targets, mirroring the tool's own skip check (node_modules present AND the lockfile root covers every declared dependency plus the plugin package) so the tool then skips its heavyweight install. Probe the tool's version at runtime rather than hardcoding it, and make every step best-effort with a logged fallback to the tool's own install so mirror drift degrades to the status quo instead of failing the run. Verified in eval-infra driver/plugin-deps.ts: pre-install → server start in 4s/415MB vs. runner-kill before.
