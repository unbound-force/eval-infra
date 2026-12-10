---
tag: content-pipeline
author: jay-flowers
category: gotcha
created_at: 2026-12-10T15:44:59Z
identity: content-pipeline-20261210T154459-jay-flowers
tier: draft
as_of: "unbound-force/eval-infra@614c30c9cfa9b6da059d5c29f90b2be370b1051c"
---

In unbound-force/eval-infra, GitHub labels `docs`, `blog`, and `tutorial` do not exist: `gh issue list --label docs|blog|tutorial --state open` returns empty even though the content pipeline is actively tracked. The repo's convention is title prefixes — `docs:` (#43), `content:` (#47, the blog/tutorial tracking issue for pooled-baseline comparison), `README:` (#93), `AGENTS.md:` (#98) — or plain path-prefixed titles. A curator run whose missing-issue check is label-filtered will falsely conclude no issue exists and file a duplicate; search open issues by title keyword (`gh issue list --state open` and match titles) before deciding a documentation, blog, or tutorial issue is missing.
