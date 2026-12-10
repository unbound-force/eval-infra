---
tag: shell-safety
author: jay-flowers
category: gotcha
created_at: 2026-12-10T15:44:52Z
identity: shell-safety-20261210T154452-jay-flowers
tier: draft
as_of: "unbound-force/eval-infra@614c30c9cfa9b6da059d5c29f90b2be370b1051c"
---

A destructive `rm -rf "$OUT"` guard that matches the raw argument against a denylist of literal strings ("$ROOT", "$HOME", "/", …) is defeated by any other spelling of the same path: relative args like `..` bypass a `$ROOT` guard entirely, because string comparison ignores cwd and normalization. eval-infra's .eval/run.sh shipped exactly that shape in the 037-us2 line. Guards on destructive operations should canonicalize first (e.g. `resolved=$(realpath -m "$OUT")`) and refuse by containment — resolved equals or is an ancestor of $ROOT or $HOME — never by literal string equality on the unnormalized argument.
