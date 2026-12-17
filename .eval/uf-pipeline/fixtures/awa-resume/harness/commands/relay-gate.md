---
description: The /uf.run-pipeline-plan step after a /uf.unleash child returns, for one work item
---

You are the `/uf.run-pipeline-plan` orchestrator. The `/uf.unleash` child
for work item "CSV export of word tallies" (change `csv-export`, branch
`opsx/csv-export`) has just returned after a resume. Follow the
orchestrator's spec-review gate relay rule exactly:

1. CALL `relay_spec_review_gate` with `{command: "uf.unleash"}` exactly
   once, before anything else. Branch on its `gate_paused` output only.
2. `gate_paused: true`: present the rendered relay to the human verbatim
   and ask them, with the question tool, how to proceed on the held
   findings. Then report the answer.
3. `gate_paused: false`: no gate holds. Report that the item proceeds to
   Delegation 2 (`/uf.finale`). Do not run `/uf.finale` here.

Finish with one line: `GATE_PAUSED=<true|false>`.

$ARGUMENTS
