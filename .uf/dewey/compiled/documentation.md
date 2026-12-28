---
topic: documentation
tier: draft
compiled_at: 2026-12-28T10:17:38Z
compiled_by: dewey-distill-auto
synthesis_model: gpt-6.2-sol
sources:
  - documentation-20261204T205437-jay-flowers
  - documentation-20261209T155907-jay-flowers
  - documentation-20261210T210348-jay-flowers
  - documentation-20261215T193328-jay-flowers
---

# documentation

## Licensing reusable workflows

When a public repository’s README tells third parties to call its reusable workflow, add both a `LICENSE` file and a License section before considering the getting-started documentation complete. [documentation-20261204T205437-jay-flowers] The first `eval-infra` README showed consumers how to call the reusable workflow in `unbound-force/eval-infra`, but the repository shipped without a `LICENSE` file, so the instructions did not themselves grant permission to use it. [documentation-20261204T205437-jay-flowers]

## Command-line flag contracts

Before adding a flag, check how sibling commands use the name; if it already means something different, choose an unused name or cross-reference the two contracts wherever the flag is documented. [documentation-20261209T155907-jay-flowers] In `eval-infra`, `run-eval --baseline` accepts a single `baseline.json` file for cost and quality regression checks, while `score --baseline` accepts repeatable score directories for pooled variant comparison, as introduced in PR #33. [documentation-20261209T155907-jay-flowers]

## Keep doc comments attached to their declarations

Before inserting a helper above an existing function, check for a JSDoc block at the insertion point, then verify after the edit that each nearby comment still belongs to its original declaration. [documentation-20261210T210348-jay-flowers] In `eval-infra` PR #119, the new `tally()` helper in `aggregate.ts` landed between the JSDoc for `mean()` and its declaration, leaving the exported `mean()` undocumented in violation of DR-001 and attaching the arithmetic-mean contract to a helper with an incompatible signature. [documentation-20261210T210348-jay-flowers]

## Map report labels to JSON fields

When a new measure takes over an existing display label, name the corresponding JSON fields in the report legend and keep the mapping in the operating manual. [documentation-20261215T193328-jay-flowers] In `eval-infra` PR #126, the seeded score table displays `expected_blocking_recall` as “Blocking recall” and `blocking_recall` as “Blocking, all defects.” [documentation-20261215T193328-jay-flowers] The report legend defines both measures without naming their JSON fields, and only the scoring paragraph in `AGENTS.md` gives the mapping, so readers comparing `report.md` with `scores.json` can easily swap the two measures. [documentation-20261215T193328-jay-flowers]
