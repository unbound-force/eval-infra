---
topic: test-quality
tier: draft
compiled_at: 2026-12-28T10:20:11Z
compiled_by: dewey-distill-auto
synthesis_model: gpt-6.2-sol
sources:
  - test-quality-20261204T211347-jay-flowers
  - test-quality-20261207T195007-jay-flowers
  - test-quality-20261207T195008-jay-flowers
  - test-quality-20261207T232114-jay-flowers
  - test-quality-20261207T232115-jay-flowers
  - test-quality-20261207T232117-jay-flowers
  - test-quality-20261209T155910-jay-flowers
  - test-quality-20261209T155936-jay-flowers
  - test-quality-20261210T154501-jay-flowers
  - test-quality-20261210T210353-jay-flowers
  - test-quality-20261214T151956-jay-flowers
  - test-quality-20261214T151957-jay-flowers
  - test-quality-20261215T193332-jay-flowers
---

# test-quality

## Golden tests and external contracts

When porting a scorer or matcher, use one trimmed real-data fixture set for two checks: score the complete fixture data with the corrected keys and pin the new numbers, then reconstruct the truncated summary and original patterns the legacy consumer actually used and compare the port’s output with the legacy report cell for cell. [test-quality-20261204T211347-jay-flowers] The first check pins current behavior; the second catches a port that appears self-consistent only because the same drift affected both sides of the golden comparison. [test-quality-20261204T211347-jay-flowers]

An SDK or HTTP stub verifies plumbing, not the external response contract: if the stub repeats the production code’s assumptions, a real field-name change can leave tests green while production silently records nulls. [test-quality-20261207T195007-jay-flowers] Capture an actual response as a golden fixture and assert the field mapping against that payload. [test-quality-20261207T195007-jay-flowers]

## Assertions that distinguish correct behavior from regressions

When review identifies an untested policy, add a test that fails if the fix is reverted. [test-quality-20261207T195008-jay-flowers] Wiring tests can pass after a guard is restored or a clear call is removed; if the policy is trapped in `main()`, extract it into an exported function and test the policy directly. [test-quality-20261207T195008-jay-flowers]

Pair boundary cases with inputs that make the correct and buggy implementations disagree. [test-quality-20261209T155910-jay-flowers] For `identical_across_reps`, one valid run and one differently digested excluded run yield `false` whether the code filters correctly and finds too few valid runs or skips filtering and finds a digest mismatch. [test-quality-20261209T155910-jay-flowers] Two identical valid runs plus a differently digested excluded run must instead yield `true`, so that case actually detects a missing filter. [test-quality-20261209T155910-jay-flowers]

When every layer injects its upstream input, add an assertion at the lowest layer that runs the real production wiring, or add one positive end-to-end case. [test-quality-20261210T154501-jay-flowers] Separate digest, aggregate, and rendering tests stayed green when `scoreRun` stopped populating `round_one_digest` or took it from a later round: `identical_across_reps` defaults to `false`, and the schema checks did not require the field. [test-quality-20261210T154501-jay-flowers]

## Fixtures for incomplete runs, older artifacts, and mixed results

For multi-round loop measures, cover interruptions that clean completions and single-round timeouts cannot exercise. [test-quality-20261210T210353-jay-flowers] Use a last round whose dispatch never consolidated to assert both `final_verdicts` of `{"": 1}` and a rendered verdict of `none`. [test-quality-20261210T210353-jay-flowers] Use a timeout after round two with recorded presence probes to assert that the dropped list contains `["B"]` and the report counts one incomplete loop. [test-quality-20261210T210353-jay-flowers]

When a field is optional in the JSON schema for backward compatibility but required in TypeScript, typed fixtures won’t naturally exercise the consumer’s missing-field fallback. [test-quality-20261214T151956-jay-flowers] For a fallback such as `ComparisonItem.measure ?? "hit"`, explicitly render a fixture with the field deleted via a cast through `unknown`, or make the field optional in the type so consumers must handle its absence. [test-quality-20261214T151956-jay-flowers]

For derived per-run measures, vary the inputs within one report rather than assigning the same value to every rep. [test-quality-20261214T151957-jay-flowers] A per-rep severity array or mixed-severity run rows can exercise both the `CRITICAL`/`HIGH` blocking tally and its decision boundary: at a clamped baseline rate of 0.95, one blocking rep out of three is flagged and two out of three are not. [test-quality-20261214T151957-jay-flowers]

## Render assertions

When a table change adds or reorders columns, extend the end-to-end assertion through every affected column and pin the header and legend as well. [test-quality-20261215T193332-jay-flowers] Golden values in `scores.json` don’t catch a swap between `expected_blocking_recall` and `blocking_recall` in Markdown, and the old row prefix `| baseline | 3 | 80% |` stops before either affected column. [test-quality-20261215T193332-jay-flowers] Pin the changed portion with distinct, already-golden values, such as `| baseline | 3 | 80% | 89% | 60% | 80% |`. [test-quality-20261215T193332-jay-flowers]

## Timing and subprocess tests

For a wait-until-deadline contract, keep the resource busy so the deadline is the only exit, then measure from before the call and assert a loose lower bound of the deadline minus slack. [test-quality-20261207T232114-jay-flowers] A terminal log alone can pass even when the function returns early, because the message can come from configuration rather than measured elapsed time. [test-quality-20261207T232114-jay-flowers]

Every test that starts a signal-ignoring fake server, including sibling tests, should issue `SIGKILL` in `finally` if the PID file exists. [test-quality-20261207T232115-jay-flowers] Don’t rely on the code under test sending enough signals to stop the fake: a regression can leave the child running after the test runner exits, and reading a missing PID file during cleanup can mask the original failure with `ENOENT`. [test-quality-20261207T232115-jay-flowers]

Binding port `0`, releasing it, and handing the port to a child leaves a window for another process to claim it. [test-quality-20261207T232117-jay-flowers] Check the child’s readiness artifact, such as its PID file, before proceeding so a startup failure is reported at readiness rather than surfacing later as a deadline timeout or cleanup error. [test-quality-20261207T232117-jay-flowers]

## Planted-defect scenarios

Make it explicit whether planted defects are meant to be found by running the scenario suite or by inspecting the fixture. [test-quality-20261209T155936-jay-flowers] In one fixture, `parseLimit` accepted `-1` while its test still expected `null`, so the suite exposed that defect while the other planted defects had tests that matched their altered behavior. [test-quality-20261209T155936-jay-flowers] Either align every covering test with its planted behavior or add a fixture self-test that verifies the workdir suite fails at exactly the intended test. [test-quality-20261209T155936-jay-flowers]
