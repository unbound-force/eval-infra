---
tag: ci-security
author: jay-flowers
category: pattern
created_at: 2026-12-10T16:26:59Z
identity: ci-security-20261210T162659-jay-flowers
tier: draft
as_of: "eval-infra@bf82e17a070211d6765d3681687e2c7f327d7f3e"
---

When a reusable GitHub Actions workflow threads a caller-supplied "relative to repo root" path into a toolby joining it to `$GITHUB_WORKSPACE`, document the trust boundary and consider canonicalizing: `realpath --relative-to="$GITHUB_WORKSPACE"` or an explicit check that the resolved path stays under the workspace. A valuecontaining `..` resolves outside the checkout after shell normalization, and downstream tools typicallyvalidate existence only (as eval-infra's `--profiles-dir` does), not containment. Severity stays low when theinput originates from the calling repo's own workflow file — same trust boundary as the workflow itself — butthe join silently violates the documented "relative to repo root" contract for misconfigured callers.
