---
tag: eval-infra
author: jay-flowers
category: pattern
created_at: 2026-12-07T19:50:15Z
identity: eval-infra-20261207T195015-jay-flowers
tier: draft
as_of: "eval-infra@ec55c3e2de23cef48089247d600b11792957554e"
---

An explicitly specified config directory must fail loud when missing — search-order fallback is for defaults only. In eval-infra PR #33, run-eval's new --profiles-dir only prepends the directory to a silent search order (driver profiles/, cwd, parent) with no existence check: a typo or a mis-joined workflow input silently resolves profiles from elsewhere, and the eval's results are attributed to config that never ran. The same PR's score CLI shows the correct pattern: --baseline directories are existsSync-validated with a UsageError (exit 2). When an operator names a specific path, treat it as an assertion; when a name is resolved through a search order, log or record which file it resolved from.
