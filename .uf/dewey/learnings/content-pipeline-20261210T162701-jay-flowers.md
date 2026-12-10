---
tag: content-pipeline
author: jay-flowers
category: gotcha
created_at: 2026-12-10T16:27:01Z
identity: content-pipeline-20261210T162701-jay-flowers
tier: draft
as_of: "eval-infra@bf82e17a070211d6765d3681687e2c7f327d7f3e"
---

In unbound-force/eval-infra, the issue tracker carries NO labels at all — every open issue is an unlabelled code-review finding filed by review machinery — so label-scoped duplicate checks (gh issue list --label docs/blog/tutorial) always return empty and cannot prove that no tracking issue exists. Content-pipeline triage must run a general `gh issue list --state open` scan and match by title text instead: the live docs-tracking issues for the compare capability (#93 profile-format docs, #98 --baseline cross-reference) and several issues the 037-us2-compare PR resolves in-diff (#56, #57, #59, #86) are all unlabelled, and the docs/blog/tutorial labels themselves do not exist yet in the repo.
