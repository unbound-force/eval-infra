---
tag: test-quality
author: jay-flowers
category: pattern
created_at: 2026-12-10T15:45:01Z
identity: test-quality-20261210T154501-jay-flowers
tier: draft
as_of: "unbound-force/eval-infra@614c30c9cfa9b6da059d5c29f90b2be370b1051c"
---

In eval-infra's pooled-baseline change, the identical-across-reps feature was tested layer-by-layer with the upstream layer injected at each seam: findingsDigest was unit-tested on its properties, aggregate was tested with hand-built round_one_digest values, and renderMarkdown was tested with identical_across_reps constructed directly — yet no test asserted the production glue `round_one_digest: findingsDigest(first.findings)` inside scoreRun. Deleting that one line, or mis-wiring it to a later round, kept `bun test` fully green because identical_across_reps fails safe to false and the new field is absent from the schema's required lists (schemaFieldProblems flags extra fields, not missing ones). Rule of thumb: when every layer of a chain injects its upstream input, the chain is verified at every joint except the glue that the production code itself owns — add one assertion at the lowest layer that runs the real glue, or a single end-to-end positive case, before calling the feature covered.
