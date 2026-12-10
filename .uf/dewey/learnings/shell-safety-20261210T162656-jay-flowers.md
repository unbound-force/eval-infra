---
tag: shell-safety
author: jay-flowers
category: gotcha
created_at: 2026-12-10T16:26:56Z
identity: shell-safety-20261210T162656-jay-flowers
tier: draft
as_of: "eval-infra@bf82e17a070211d6765d3681687e2c7f327d7f3e"
---

A `rm -rf` on a user-supplied output directory must be guarded by containment, not by an allowlist of famous paths. An allowlist (repo root, `/`, `$HOME`, ...) protects only the paths its authornamed; every path they did not think of — a sibling checkout, a subdirectory like `src/`, or thecaller's own CWD — is deleted as happily as the intended output root. In eval-infra's `.eval/run.sh`, the guardcase-block also anchored on the script's own directory (`$(dirname $0)` → .eval), not the repo root, leaving theworking tree itself outside the protected set. Prefer asserting the resolved path lives under a dedicatedoutput root (e.g. realpath + prefix check against `$ROOT/out`), which fails safe for every unforeseen argument.
