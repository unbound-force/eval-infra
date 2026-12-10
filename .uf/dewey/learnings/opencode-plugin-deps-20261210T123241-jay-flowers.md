---
tag: opencode-plugin-deps
author: jay-flowers
category: gotcha
created_at: 2026-12-10T12:32:41Z
identity: opencode-plugin-deps-20261210T123241-jay-flowers
tier: draft
as_of: "eval-infra@3997b221c060679e1aa8c6d31523cc7d0a29e1f4"
---

OpenCode (1.18/1.19) installs its `@opencode-ai/plugin` dependency (at its own version, via @npmcli/arborist) into every config directory at server start-up: the global XDG dir, each `.opencode` from the project dir up to the git root, `~/.opencode`, and `OPENCODE_CONFIG_DIR`. On a cold npm cache it resolves the package's optional peers (react, solid-js, @opentui/*, react-devtools-core, effect — 88 packages) from full registry metadata, and memory grows by hundreds of MB/s into gigabytes — enough for the kernel/CI to kill a fresh runner (eval-infra#51; re-runs pass because npm's cache is then warm). Workaround used by eval-infra driver/plugin-deps.ts: before starting the server, run plain `npm install --prefix <dir> --save-exact --ignore-scripts --no-audit --no-fund @opencode-ai/plugin@$(opencode --version)` into each config directory. npm does not fetch the optional peers, and the result satisfies OpenCode's own skip check — `node_modules` exists AND `package-lock.json`'s root entry locks every dependency `package.json` declares plus `@opencode-ai/plugin` — so the expensive arborist path never runs. The pin matters: an unpinned or mismatched version would leave the lock disagreeing with the server's plugin expectation (any installed version satisfies the skip check today, but exact pinning matches what OpenCode itself would install). Treat npm failure as best-effort: log and let OpenCode fall back to its own installer. Anyone debugging CI runners dying 2-4 minutes into opencode start-up with no error output (exit 143 / shutdown signal) should suspect this path first.
