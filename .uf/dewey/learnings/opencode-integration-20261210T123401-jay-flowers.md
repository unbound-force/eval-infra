---
tag: opencode-integration
author: jay-flowers
category: decision
created_at: 2026-12-10T12:34:01Z
identity: opencode-integration-20261210T123401-jay-flowers
tier: draft
as_of: "eval-infra@3997b221c060679e1aa8c6d31523cc7d0a29e1f4"
---

Pre-satisfying an external tool's internal install-skip check by mirroring its implementation (as eval-infra's plugin-deps.ts mirrors opencode 1.18/1.19 ConfigPaths.directories and the Npm.install skip rule for @opencode-ai/plugin) is a deliberate, time-bounded coupling: nothing fails loudly when the external tool changes — a divergent skip check simply lets the tool run its own installer again, silently restoring the CI memory blowup the mirror was built to prevent. Pin the verified external version in the module header (plugin-deps.ts does: 'ConfigPaths.directories in opencode 1.18/1.19') and re-verify the mirror whenever the SDK pin moves; treat an upgrade of the runtime as a trigger to re-read the mirrored source.
