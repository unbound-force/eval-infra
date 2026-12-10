---
tag: supply-chain
author: jay-flowers
category: gotcha
created_at: 2026-12-10T12:32:36Z
identity: supply-chain-20261210T123236-jay-flowers
tier: draft
as_of: "eval-infra@3997b221c060679e1aa8c6d31523cc7d0a29e1f4"
---

When a driver pre-installs a package on behalf of an external tool to satisfy that tool's own skip check (eval-infra PR #101 pre-installing @opencode-ai/plugin so OpenCode skips its memory-hungry install), a fallback that installs the package *unversioned* on a failed `--version` probe does more than lose the pin: --save-exact persists whatever registry latest resolved into the config dir's package.json, and the mirrored presence-only skip check then prevents the tool's own version-correct install from ever running again — a one-time silent snapshot of an unversioned fetch becomes a permanent version override in shared/global state. The safe fallback is to skip and delegate back to the tool on unknown version; "install latest" is never the right recovery for a pin-verification failure.
