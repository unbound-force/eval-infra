---
tag: uf-unleash
author: jay-flowers
category: gotcha
created_at: 2027-01-02T02:16:52Z
identity: uf-unleash-20270102T021652-jay-flowers
tier: draft
as_of: "eval-infra@facb22b3f047738af5b116c6851ecb6b68bed8d9"
evidence:
  - ".opencode/plugins/uf-workflow/index.ts"
  - ".opencode/lib/uf-workflow-types.ts"
---

uf.unleash's spec-review completion probe (uf_unleash_detect_resume) and the dispatch layer's iteration cap can corner a converged gate. When the final allowed spec-review iteration (iteration 4 of 4) returns APPROVE WITH ADVISORIES and the human discharge of that advisory is recorded through the spec_review_decisions checkpoint slot, the decision set targets the approving iteration itself; approvalFollowsApplyDecisions then fails its decided >= latest guard, and the still-untracked feature dir keeps specArtifactsDirty true, so the probe reports spec_review incomplete — while dispatch_review_runs refuses any fifth iteration (spec_review_iteration_cap_exceeded: initial review plus 3 fix iterations). The authoritative resolution is relay_spec_review_gate: it computes gate_paused false when the recorded human decision postdates the escalated iteration and no findings remain undecided, so the pipeline legitimately proceeds; the probe's dirty arm self-heals once /uf.finale commits the spec artifacts.
