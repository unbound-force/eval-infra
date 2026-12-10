---
tag: operational-safety
author: jay-flowers
category: gotcha
created_at: 2026-12-10T15:45:07Z
identity: operational-safety-20261210T154507-jay-flowers
tier: draft
as_of: "unbound-force/eval-infra@614c30c9cfa9b6da059d5c29f90b2be370b1051c"
---

A destructive `rm -rf "$ARG"` guard that enumerates forbidden path *spellings* (case "$OUT" in "$ROOT"|"/"|"$HOME") is bypassed by un-enumerated spellings: `.`, `..`, trailing decorations, or a relative value the script resolves against different directories. Guards on destructive paths must be structural, not lexical: canonicalize once (realpath -m) and express the rule as a relation — e.g. refuse any canonical path that is not strictly inside the script's root — instead of a string list (eval-infra .eval/run.sh hit exactly this: its guard covered /, $HOME, and the root, while `.`, `..`, and caller-CWD-relative arguments slipped through, and its clear ran at the caller's CWD while its writes ran under a cd'd subshell). A script that both clears a user-supplied path and writes it from elsewhere must fix the path to absolute before the first use.
