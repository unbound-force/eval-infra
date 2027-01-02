---
tag: review-dispatch
author: jay-flowers
category: gotcha
created_at: 2027-01-02T02:16:52Z
identity: review-dispatch-20270102T021652-jay-flowers
tier: draft
as_of: "eval-infra@facb22b3f047738af5b116c6851ecb6b68bed8d9"
evidence:
  - ".opencode/lib/uf-workflow-types.ts"
  - ".opencode/lib/review-diff.ts"
  - ".opencode/lib/review-dispatch-sibling-evidence.ts"
---

capture_review_diff fails with git_error/ENOBUFS once the tracked working-tree diff passes about 1 MiB: the plugin's default git executor (defaultGitExec in .opencode/lib/uf-workflow-types.ts) calls execFileSync without a maxBuffer override, so Node's 1 MiB default cap kills the `git diff <base>` subprocess even though the tool's own content bounds would allow the diff (8 MiB total cap, 200-file cap). The opencode-v2-driver change's 74-file diff is 1.37 MB, so every capture on that tree failed. The working precedent (set during its code review and reused for the spec-review confirmation) is to write the equivalent diff via bash (`git diff <base-sha> > /tmp/opencode/<name>.patch`, plus the feature dir's untracked files rendered as new-file sections when the review target is the spec artifacts) and pass it as diff_path to dispatch_review_runs with hand-derived input_context and change_profile. The proper fix is a maxBuffer on defaultGitExec — the sibling-evidence lib already sets 2 MiB explicitly.
