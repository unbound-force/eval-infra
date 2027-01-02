---
tag: github-actions
author: jay-flowers
category: pattern
created_at: 2027-01-02T02:16:48Z
identity: github-actions-20270102T021648-jay-flowers
tier: draft
as_of: "eval-infra@facb22b3f047738af5b116c6851ecb6b68bed8d9"
evidence:
  - ".github/workflows/reusable_opencode_eval.yml"
  - "README.md"
---

Calling a reusable GitHub Actions workflow twice in one run needs two optional inputs to keep the runs independent: `artifact-name` (default `eval-results`) so the second run's upload does not clobber the first, and `post-comment` (default `true`) so only one run posts/updates the PR comment and the two comment jobs cannot race on the shared comment marker. Both defaults preserve existing single-call callers byte-for-byte.
