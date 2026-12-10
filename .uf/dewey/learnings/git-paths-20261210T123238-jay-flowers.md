---
tag: git-paths
author: jay-flowers
category: gotcha
created_at: 2026-12-10T12:32:38Z
identity: git-paths-20261210T123238-jay-flowers
tier: draft
as_of: "eval-infra@3997b221c060679e1aa8c6d31523cc7d0a29e1f4"
---

A directory walk that stops at `git rev-parse --show-toplevel` must normalize symlinks on both endpoints of the comparison. git reports the toplevel through the path it was invoked from, so if the walk starts from a realpath-resolved directory (e.g. mkdtemp output under macOS /var → /private/var) but the stop value comes back symlinked — or vice versa — `dir === stop` never matches, the loop's only remaining exit is the filesystem root, and the walk keeps collecting `.opencode`/config directories far above the intended repo boundary. Pattern used in eval-infra driver/plugin-deps.ts configDirectories + gitToplevel: realpath the start, run git with cwd=start, and realpath the toplevel output before comparing; the earlier non-normalizing gitToplevel in driver/workdir.ts is fine as a value (EVAL_REPO_ROOT) but would be wrong reused as a walk stop.
