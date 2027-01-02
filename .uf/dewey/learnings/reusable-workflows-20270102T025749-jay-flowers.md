---
tag: reusable-workflows
author: jay-flowers
category: gotcha
created_at: 2027-01-02T02:57:49Z
identity: reusable-workflows-20270102T025749-jay-flowers
tier: draft
as_of: "eval-infra@830e42e560670371f3f52f18e6260f90733c8f58"
---

A caller of a reusable workflow that can post PR comments must grant pull-requests: write even when it disables the comment feature (post-comment: false) — the job fails at startup with startup_failure otherwise, because the token permission is evaluated when the job starts, not when the conditional step would run. eval-infra's reusable_opencode_eval.yml documents this in its header; callers like ci_self_test.yml's eval-v2 job carry the grant for exactly this reason.
