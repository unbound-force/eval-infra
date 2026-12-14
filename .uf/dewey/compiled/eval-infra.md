---
topic: eval-infra
tier: draft
compiled_at: 2026-12-14T10:05:32Z
compiled_by: dewey-distill-auto
synthesis_model: gpt-6.2-sol
sources:
  - eval-infra-20260802T175302-jay-flowers
  - eval-infra-20260802T175305-jay-flowers
  - eval-infra-20260802T175309-jay-flowers
---

# eval-infra

## Observing driver events without coupling metrics to the driver

When porting the OpenCode driver from `scripted/opencode-driver.ts` to eval-infra, add an optional `onEvent` callback to `DriverOptions` so token capture can observe the SSE stream without putting metrics logic in the driver. [eval-infra-20260802T175302-jay-flowers]
The `runCommand` loop calls `opts.onEvent?.(event)` for every SSE event, and `TokenCapture.handleEvent()` accumulates metrics from `step_finish`, `step_start`, and `tool_use` events. [eval-infra-20260802T175302-jay-flowers]
This Observer pattern lets batch-fix orchestration and other callers reuse the driver without incurring token-capture overhead. [eval-infra-20260802T175302-jay-flowers]

## Defaulting numeric CLI arguments

In `run-eval.ts`, use `||` rather than `??` when parsing epsilon and tolerance with `Number()` if `NaN` should fall back to the default. [eval-infra-20260802T175305-jay-flowers]
`Number(undefined)` returns `NaN`, which is neither `null` nor `undefined`, so `??` leaves it unchanged. [eval-infra-20260802T175305-jay-flowers]
If `--epsilon` is passed without a value, that `NaN` makes comparisons such as `NaN > threshold` return false, silently disabling the regression detection gate. [eval-infra-20260802T175305-jay-flowers]

## Composing fixture-specific answers with shared defaults

Replace the batch-fix-specific `AnswerContext` fields (`issueUrl`, `issueTitle`, `issueNumber`, and `changeName`) with fixture-driven `vars: Record<string, string>`. [eval-infra-20260802T175309-jay-flowers]
Keep all 40+ existing regex patterns in the shared `ANSWER_PATTERNS` array and preserve backward compatibility with lookups such as `ctx.vars.issueUrl ?? ""`. [eval-infra-20260802T175309-jay-flowers]
`loadFixtureAnswers()` parses `answers.yaml` into `AnswerPattern` objects, and `mergePatterns()` places fixture patterns before the shared patterns. [eval-infra-20260802T175309-jay-flowers]
Because the first match wins, fixture-specific answers take priority while the shared patterns remain a fallback for common questions. [eval-infra-20260802T175309-jay-flowers]
