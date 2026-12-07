---
tag: openspec
author: jay-flowers
category: context
created_at: 2026-12-07T23:21:21Z
identity: openspec-20261207T232121-jay-flowers
tier: draft
as_of: "eval-infra@63d31b26b1a90abb5b550cd14f57b32aee8fbb77"
---

eval-infra's openspec deltas follow the repo's own scaffolded template (openspec/schemas/unbound-force/templates/spec.md): named `### Requirement:` headings, no FR identifiers, no requirement-numbering allocation header — as do both pre-existing changes (serve-in-workdir, enmaas-provider). The deployed meta-prompt convention pack (MP-002, MP-013, MP-014) instead requires capability-prefixed FR ids opening each requirement body and an allocation header at the top of each delta, plus under-72-char prose wrap (MP-004) and numbered design decisions (MP-012). The divergence is repo-wide, so reviews should flag it as a governance decision to make once (adopt FR ids going forward, or record the divergence) rather than as per-change drift — ideally before the first MODIFIED delta needs to reference a requirement by id.
