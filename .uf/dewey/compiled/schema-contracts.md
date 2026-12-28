---
topic: schema-contracts
tier: draft
compiled_at: 2026-12-28T10:19:38Z
compiled_by: dewey-distill-auto
synthesis_model: gpt-6.2-sol
sources:
  - schema-contracts-20261204T211334-jay-flowers
  - schema-contracts-20261204T211339-jay-flowers
  - schema-contracts-20261204T211342-jay-flowers
  - schema-contracts-20261214T151941-jay-flowers
---

# schema-contracts

## Test every published schema against the code

When a PR publishes a JSON Schema for a shape that hand-written TypeScript produces or validates, add a conformance test for each schema in the same PR: check a produced object or loaded fixture for undeclared keys and missing required keys. [schema-contracts-20261204T211334-jay-flowers] In eval-infra PR #11, `score.test.ts` used `schemaFieldProblems` to make those checks against `score-report.schema.json`, but nothing loaded `answer-key.schema.json` to check it against the validator in `answer-key.ts`, even though `AGENTS.md` cited the schema as authoritative. [schema-contracts-20261204T211334-jay-flowers]

Structural checks catch field-name drift, not differences in string lengths, enum values, patterns, or uniqueness rules. [schema-contracts-20261204T211339-jay-flowers] In eval-infra PR #11, `answer-key.schema.json` accepted empty requirement, file, and pattern strings and duplicate defect IDs that the hand-written validator rejected. [schema-contracts-20261204T211339-jay-flowers] Match the schema to the validator’s intended strictness, then check that the schema accepts fixtures the validator accepts and rejects minimal cases the validator rejects. [schema-contracts-20261204T211339-jay-flowers]

## Publish fields when the producer emits them

A check that walks the keys in generated `scores.json` can catch an emitted key missing from the schema, but it cannot catch an optional schema field that no code emits. [schema-contracts-20261204T211342-jay-flowers] Add optional fields in the same change that starts emitting them; if a field is deliberately declared early, label it as reserved in its description so consumers do not mistake it for a current capability. [schema-contracts-20261204T211342-jay-flowers]

## Define defaults for every legacy row shape

When an optional enum changes how report counts are interpreted, check the meaning of an omitted field against every legacy row shape before documenting a default. [schema-contracts-20261214T151941-jay-flowers] For eval-infra’s comparison `measure`, defaulting to `hit` fits legacy defect rows but reverses the interpretation of clean-scenario rows whose subject is `false-block`: more false blocks are worse, not better. [schema-contracts-20261214T151941-jay-flowers] Derive the missing `measure` from the legacy subject, document that rule in the field description, and use the same rule in the renderer fallback. [schema-contracts-20261214T151941-jay-flowers]
