---
topic: eval-scenarios
tier: draft
compiled_at: 2026-12-28T10:18:52Z
compiled_by: dewey-distill-auto
synthesis_model: gpt-6.2-sol
sources:
  - eval-scenarios-20261207T195011-jay-flowers
  - eval-scenarios-20261208T194906-jay-flowers
  - eval-scenarios-20261209T155927-jay-flowers
---

# eval-scenarios

## Record the settings each profile actually dispatches

Put `record_agents` on the same profile as the `config_override` it verifies: the variant that changes reviewer behavior in a planted-defect scenario and the control in a pooled-baseline comparison. [eval-scenarios-20261207T195011-jay-flowers, eval-scenarios-20261209T155927-jay-flowers]

A variant can silently ignore its override, run with unchanged reviewer settings, and show no delta; a separate recording profile cannot expose that failure because each profile runs on an isolated server. [eval-scenarios-20261207T195011-jay-flowers] When the profile format supports both keys in one file, adding `record_agents` to the variant is a one-line fix for the blind spot covered by spec 037 FR-009 / US2 scenario 4. [eval-scenarios-20261207T195011-jay-flowers]

Every regression flag in a pooled-baseline comparison depends on the control, so a silently ignored control override leaves both flagged and unflagged results resting on unverified settings. [eval-scenarios-20261209T155927-jay-flowers] Spec 037 T040 assigns `record_agents` to the baseline so its `run.json` shows the model and settings the control actually dispatched. [eval-scenarios-20261209T155927-jay-flowers]

## Exclude expected empty results from digest warnings

In eval-infra scoring (spec 037 R2), `round_one_digest` is the SHA-256 hash of the sorted per-finding lines, so every repetition with zero findings produces the same digest, `sha256("")`. [eval-scenarios-20261208T194906-jay-flowers] A warning that identical digests may mean settings never reached the reviewers therefore fires even when a clean scenario correctly produces no findings in all three default repetitions. [eval-scenarios-20261208T194906-jay-flowers] Require at least one finding before treating matching digests as suspicious, or limit the warning to scenario kinds where an empty result is itself suspicious. [eval-scenarios-20261208T194906-jay-flowers]
