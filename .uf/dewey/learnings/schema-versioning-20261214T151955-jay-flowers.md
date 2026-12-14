---
tag: schema-versioning
author: jay-flowers
category: pattern
created_at: 2026-12-14T15:19:55Z
identity: schema-versioning-20261214T151955-jay-flowers
tier: draft
as_of: "eval-infra@f31dcb11f6c7adbeab61cc4a2a42b453e3e4e950"
---

When a versioned JSON artifact gains a field without a version bump, split the contracts deliberately: keep the field optional in the JSON schema (so files already on disk still validate) but required in the producer's TypeScript type (so tsc forces every construction site to set it), and give the renderer a runtime default (`x ?? fallback`) for JSON-parsed legacy data that bypasses the type system. eval-infra's scores.json v1.0.0 gained `comparison.items[].measure` this way: readBaselines performs only structural checks (never full schema validation of a baseline's own comparison), so old and new score directories pool together, and the version const must stay 1.0.0 because bumping it would make readBaselines reject every pre-existing baseline directory.
