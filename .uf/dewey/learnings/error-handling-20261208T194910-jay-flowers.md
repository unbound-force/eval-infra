---
tag: error-handling
author: jay-flowers
category: pattern
created_at: 2026-12-08T19:49:10Z
identity: error-handling-20261208T194910-jay-flowers
tier: draft
as_of: "eval-infra@ae87d56a893a4353277597ffdd6aae4bbfc379c6"
---

In multi-input ingestion loops, name the failing input on every failure path, not just the cheap ones. In eval-infra PR #33's compare.ts, readBaselines validates each --baseline directory with path-contextual errors for the easy checks (missing scores.json, wrong version) but leaves JSON.parse and the unguarded report.version field access unwrapped — so a truncated scores.json exits 2 with a bare 'Unexpected end of JSON input' while the operator pools three or more directories and must bisect manually. The fix pattern already existed in the same PR: parseProfile wraps JSON.parse in try/catch and rethrows '<path>: not valid JSON: <message>', and validates the parsed shape before field access. When adding a loop over operator-named inputs, wrap the parse and validate the shape per item at introduction time; presence and version checks alone leave the most likely real-world failure (partial writes, corrupt files) as the least diagnosable one.
