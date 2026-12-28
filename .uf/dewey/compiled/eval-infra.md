---
topic: eval-infra
tier: draft
compiled_at: 2026-12-28T10:17:51Z
compiled_by: dewey-distill-auto
synthesis_model: gpt-6.2-sol
sources:
  - eval-infra-20260802T175302-jay-flowers
  - eval-infra-20260802T175305-jay-flowers
  - eval-infra-20260802T175309-jay-flowers
  - bun-cli-20261210T162700-jay-flowers
  - bun-cli-testing-20261210T152012-jay-flowers
  - ci-cd-20261207T190327-jay-flowers
  - ci-cd-20261208T192701-jay-flowers
  - ci-security-20261209T155901-jay-flowers
  - cli-flag-interactions-20261204T211343-jay-flowers
  - config-activation-20261210T162707-jay-flowers
  - config-injection-20261207T195000-jay-flowers
  - content-pipeline-20261210T162701-jay-flowers
  - conventions-20261204T211336-jay-flowers
  - dependabot-20261206T221118-jay-flowers
  - dependency-management-20261210T123237-jay-flowers
  - documentation-20261204T205436-jay-flowers
  - documentation-20261204T205438-jay-flowers
  - documentation-20261204T211338-jay-flowers
  - documentation-20261207T161123-jay-flowers
  - documentation-20261207T185129-jay-flowers
  - documentation-20261207T190329-jay-flowers
  - documentation-20261208T192703-jay-flowers
  - documentation-20261208T194901-jay-flowers
  - documentation-20261208T194902-jay-flowers
  - documentation-triage-20261207T195004-jay-flowers
  - documentation-triage-20261207T232113-jay-flowers
  - error-handling-20261204T211345-jay-flowers
  - error-handling-20261207T232108-jay-flowers
  - error-handling-20261208T194910-jay-flowers
  - eval-driver-20261207T185124-jay-flowers
  - eval-driver-20261207T185134-jay-flowers
  - eval-driver-20261210T123400-jay-flowers
  - eval-driver-20261210T210347-jay-flowers
  - eval-infra-20261204T205440-jay-flowers
  - eval-infra-20261204T205441-jay-flowers
  - eval-infra-20261207T161116-jay-flowers
  - eval-infra-20261207T161133-jay-flowers
  - eval-infra-20261207T194958-jay-flowers
  - eval-infra-20261207T195006-jay-flowers
  - eval-infra-20261207T195015-jay-flowers
  - eval-infra-20261207T195017-jay-flowers
  - eval-infra-20261208T194855-jay-flowers
  - eval-infra-20261208T194858-jay-flowers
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

When a flag changes how often work runs, audit every consumer of the parsed arguments, including estimation, reporting, and summary writing. [cli-flag-interactions-20261204T211343-jay-flowers]
Adding `--reps N` to `run-eval.ts` left the dry-run estimator reporting a single run's cost, underestimating the total by a factor of N. [cli-flag-interactions-20261204T211343-jay-flowers]

## Composing fixture-specific answers with shared defaults

Replace the batch-fix-specific `AnswerContext` fields (`issueUrl`, `issueTitle`, `issueNumber`, and `changeName`) with fixture-driven `vars: Record<string, string>`. [eval-infra-20260802T175309-jay-flowers]
Keep all 40+ existing regex patterns in the shared `ANSWER_PATTERNS` array and preserve backward compatibility with lookups such as `ctx.vars.issueUrl ?? ""`. [eval-infra-20260802T175309-jay-flowers]
`loadFixtureAnswers()` parses `answers.yaml` into `AnswerPattern` objects, and `mergePatterns()` places fixture patterns before the shared patterns. [eval-infra-20260802T175309-jay-flowers]
Because the first match wins, fixture-specific answers take priority while the shared patterns remain a fallback for common questions. [eval-infra-20260802T175309-jay-flowers]

## Testing the Bun CLI through production code paths

Guard `await main()` with `if (import.meta.main)` so tests can import `run-eval.ts` without starting the pipeline, while direct CLI execution behaves as before. [bun-cli-20261210T162700-jay-flowers, bun-cli-testing-20261210T152012-jay-flowers]
PR #33 exports `applyProfileDecision` and `executeFixture`; the latter accepts a `driverFactory` and sandboxable preinstall options (`env`, `home`, and `run`), while `OpencodeDriver` accepts a `serverFactory` that can capture the options passed to `createOpencodeServer`, including `inlineConfig`. [bun-cli-20261210T162700-jay-flowers]
Keep the production factories as defaults so contract tests use the real execution path, including `run.json` writes and the profile-telemetry `finally` block, without starting a server or running npm against machine-global directories. [bun-cli-20261210T162700-jay-flowers]

## Resolving profiles and delivering server config

Resolve a variant the same way in single-profile and matrix mode: `--profile baseline` once skipped the override that `--profiles baseline,x` applied, so `score --baseline` could pool runs carrying the same name but using different configurations. [eval-infra-20261207T161116-jay-flowers]
Route both modes through `applyProfileDecision`, write `{}` even for an empty `config_override`, and clear `OPENCODE_CONFIG_CONTENT` when the profile is missing so neither ambient config nor a previous matrix iteration can leak into the run. [config-injection-20261207T195000-jay-flowers, eval-infra-20261208T194855-jay-flowers]
At server startup, parse `OPENCODE_CONFIG_CONTENT` and pass the result as the SDK's `config` option: `createOpencodeServer` replaces the child variable with that option, which defaults to `{}`, rather than preserving the parent's value. [eval-infra-20261207T161133-jay-flowers, eval-infra-20261208T194855-jay-flowers]
The TC-006 regression test covers the configuration contract and checks that both invocation paths use the same decision function. [eval-infra-20261208T194855-jay-flowers]

Treat an explicit `--profiles-dir` as an assertion: reject a missing directory with a usage error and exit 2 rather than silently continuing the default search, and record the resolved profile path per run. [eval-infra-20261207T194958-jay-flowers, eval-infra-20261207T195015-jay-flowers]
Document both the scenario and driver profile locations and their precedence: with `--profiles-dir .eval/profiles`, the scenario's `baseline` selected `claude-opus-4-6`, while the driver's built-in `baseline` selected `glm-5-3`. [eval-infra-20261207T195006-jay-flowers]
A wrapper that always passes the flag does not protect readers following a bare `--profile baseline` example from recording an incompatible baseline. [eval-infra-20261207T195006-jay-flowers]

When repairing an inert override path, inventory the dormant configs that will activate, identify which consumers select them by default, and document the effects in the README or runbook rather than only in the PR. [config-activation-20261210T162707-jay-flowers]
In PR #33, fixing the SDK wiring activated both a model pin and a plugin install for reusable-workflow consumers running the default `--profile baseline`. [config-activation-20261210T162707-jay-flowers]

## Keeping driver setup, startup, and cleanup isolated

`withCwd` and `withEnv` mutate process-wide state for the entire awaited SDK call, through server readiness, so even unrelated callbacks can observe the temporary cwd or environment. [eval-driver-20261207T185124-jay-flowers, eval-driver-20261207T185134-jay-flowers]
Before using this pattern, verify that the orchestration is strictly sequential, no concurrent code resolves relative paths during the window, and each directory passed to `chdir` exists and is absolute. [eval-driver-20261207T185124-jay-flowers]
The awaited profile, fixture, and repetition loops make the current `withCwd` approach viable; any future fixture parallelism needs per-child cwd instead of reusing a process-wide directory change. [eval-driver-20261207T185134-jay-flowers]

Run version detection, dependency preinstall, and repository-boundary queries before entering `withEnv(prepared.env, ...)`. [eval-driver-20261210T123400-jay-flowers]
The fixture stub directory is prepended to `PATH` there, so scenario stubs for `git`, `npm`, or `opencode` can shadow the real tools if driver housekeeping runs inside the fixture environment. [eval-driver-20261210T123400-jay-flowers]

When OpenCode's startup install exhausts CI resources resolving optional peers, probe the running tool's version and use plain npm to preinstall the matching `@opencode-ai/plugin` into each directory OpenCode targets. [dependency-management-20261210T123237-jay-flowers]
Mirror the tool's skip check: `node_modules` must exist and the lockfile root must cover all declared dependencies plus the plugin. [dependency-management-20261210T123237-jay-flowers]
Keep preinstall best-effort and log any fallback to the native installer so changes to its skip logic do not turn the optimization into a hard failure. [dependency-management-20261210T123237-jay-flowers]
In the reported test, the `plugin-deps.ts` preinstall path brought startup down to 4s/415MB where the cold-cache native install had killed the runner. [dependency-management-20261210T123237-jay-flowers]

A cleanup method awaited in `finally` must enforce its own no-throw contract: catch and log failures from external-boundary operations so cleanup cannot replace the original result. [error-handling-20261207T232108-jay-flowers]
For `OpencodeDriver.stop()`, the deadline path alone is not enough; parsing the SDK's server URL and invoking close or kill must also honor that contract. [error-handling-20261207T232108-jay-flowers]

## Keeping scoring inputs and results trustworthy

Extract shared constants when synthetic marker strings become cross-module contracts. [conventions-20261204T211336-jay-flowers]
`run-eval.ts` inserts the synthetic rows `"run completed"` and `"trajectory"`, `scoring.ts` exempts those labels from validity-assertion exclusion so timed-out runs keep round-one scores under FR-015, and `runs.ts` uses `"run completed"` to derive legacy `exit_status`. [conventions-20261204T211336-jay-flowers]
A producer-side rename can silently exclude runs without a compile error; the third occurrence is the CS-004 threshold for extracting the shared constant. [conventions-20261204T211336-jay-flowers]

Use typed errors rather than message matching to implement CLI exit codes. [error-handling-20261204T211345-jay-flowers]
In `score.ts`, matching `/run record/` made bad-input exit 2 depend on the wording of `loadRunRecord` errors; follow the `AnswerKeyError` pattern and catch read failures explicitly because a successful existence check does not guarantee a readable file. [error-handling-20261204T211345-jay-flowers]
For pooled inputs, preserve path context on every failure: `readBaselines` should identify the specific `scores.json` on parse errors and validate its shape before reading `report.version`, as `parseProfile` does for profile parsing. [error-handling-20261208T194910-jay-flowers]

Use fresh output directories or validate the expected variant and repetition counts before scoring. [eval-infra-20261207T195017-jay-flowers]
`score --in` recursively ingests every `run.json`, and `run-eval` does not remove records from earlier runs, so reducing repetitions, renaming a profile, or removing a fixture can silently mix old and new records in tallies, repetition digests, and baseline comparisons. [eval-infra-20261207T195017-jay-flowers]
Also assert that the scored set or comparison items are non-empty: `.eval/run.sh` could print Done after the report-only scorer returned success with “Nothing to compare” because neither the fixture directory nor the per-run snapshots supplied answer keys. [eval-infra-20261208T194858-jay-flowers]

Enforce documented file constraints when a manual probe gains an automatic consumer. [eval-driver-20261210T210347-jay-flowers]
PR #119 made `recordProbes` evaluate probes automatically for seeded isolated runs, but `present.file` was documented as workdir-relative and validated only as a non-empty string. [eval-driver-20261210T210347-jay-flowers]
Reject absolute and parent-traversal paths, verify the resolved file stays inside the workdir, and check that it is a regular file within the read-size limit before opening it. [eval-driver-20261210T210347-jay-flowers]
Because these isolated workdirs already run the fixture's `setup.sh`, the identified risks were corruption of the FR-014 dropped measure and a pipeline hang, not a new privilege boundary. [eval-driver-20261210T210347-jay-flowers]

## Validating reusable workflows

Put acceptance-critical preflight logic in a testable script rather than an inline Actions `run:` block: actionlint cannot verify the workflow's specified failure semantics, and reviewers otherwise have to reproduce the logic outside the test suite. [ci-cd-20261207T190327-jay-flowers]
Load the script from the reusable workflow repository's own sparse checkout at the same SHA, never the untrusted caller checkout, and parameterize its output destinations so `bun test` can exercise the scenarios; `.eval/lib/key-from-opencode-config.sh` is the reference shape. [ci-cd-20261207T190327-jay-flowers]

Install Bun before parsing `OPENCODE_CONFIG_CONTENT` and normalize it with `bun -e 'process.stdout.write(JSON.stringify(Bun.JSONC.parse(await Bun.stdin.text())))'` before passing it to jq. [ci-cd-20261208T192701-jay-flowers]
Plain JSON is a subset of JSONC, while strict jq parsing rejected comments and trailing commas that OpenCode accepts, breaking runs after the Vertex-to-EnMaaS switch until PR #82. [ci-cd-20261208T192701-jay-flowers]
Suppress parser stderr and emit a generic `::error::` message because parser diagnostics can quote secret fragments that GitHub masking does not hide. [ci-cd-20261208T192701-jay-flowers]

Pass caller-controlled workflow inputs through environment variables rather than interpolating Actions expressions into shell source. [ci-security-20261209T155901-jay-flowers]
Bash does not recursively execute command substitutions contained in the value of a normally expanded, quoted variable; the danger is putting untrusted text into shell source or explicitly re-evaluating it.
For a path input such as `profiles-dir`, validate its characters and separately enforce containment within the workspace: a character allowlist can still admit parent-directory components, and an existence check does not prove containment. [ci-security-20261209T155901-jay-flowers]

Before enabling Dependabot for `github-actions`, verify that pull requests can pass a required check without secrets. [dependabot-20261206T221118-jay-flowers]
In eval-infra, `ci_self_test.yml` limits its secret-consuming eval job to same-repo heads and excludes `dependabot[bot]`, while `ci.yml` provides the secretless “CI OK” check through frozen-lockfile install, typechecking, and unit tests. [dependabot-20261206T221118-jay-flowers]
A green Dependabot pin bump therefore does not prove that the changed workflow ran; the push-to-main self-test and weekly drift cron provide post-merge verification. [dependabot-20261206T221118-jay-flowers]

## Documenting the consumer and operator contracts

The earlier AGENTS-only layout was superseded by an audience split: `README.md` is the consumer guide for fixture layout, reusable-workflow inputs, local options, and development setup, while `AGENTS.md` is the operating manual for scoring commands, profiles, and report semantics. [documentation-20261204T211338-jay-flowers, documentation-20261207T161123-jay-flowers, documentation-20261207T185129-jay-flowers]
`CLAUDE.md` and `.cursorrules` reference `AGENTS.md` rather than duplicating it, and the repository still has no `CHANGELOG.md`. [documentation-20261204T211338-jay-flowers, documentation-20261207T161123-jay-flowers]
List new orchestration scripts in the `AGENTS.md` structure map and link them from the relevant operating section, as with `.eval/run.sh` and the end-to-end scoring workflow. [documentation-20261208T194902-jay-flowers]

Verify CLI documentation against `driver/package.json`, the entry points' argument parsers, and their consuming call sites; use `driver/schemas/answer-key.schema.json` and the golden keys under `driver/__tests__/golden/keys*/` for answer-key format claims. [documentation-20261204T211338-jay-flowers, documentation-20261204T205436-jay-flowers]
For example, `--timeout` supplies a fallback of 900 seconds: `(task.timeout_seconds ?? args.timeout)` gives a fixture's own `timeout_seconds` precedence. [documentation-20261204T205436-jay-flowers]
Keep workflow defaults, CLI defaults, and fixture examples in the README synchronized with the workflow, parser, and shipped fixtures; PR #9 used `.eval/fixtures/driver-smoke` for its examples. [eval-infra-20261204T205440-jay-flowers]
Audit linked design artifacts as well: `specs/001-eval-infra-tooling/quickstart.md` still showed `jflowers/eval-infra`, OpenCode 1.2.26, and an obsolete two-job caller, whereas the shipped consumer contract is in `README.md` and `reusable_opencode_eval.yml` in `unbound-force/eval-infra`. [documentation-20261204T205438-jay-flowers, eval-infra-20261204T205441-jay-flowers]
The self-test notes explain the historical move to OpenCode 1.18.11: the 1.2.x server sent no events the SDK understood, so every fixture timed out. [eval-infra-20261204T205441-jay-flowers]

When adding an input, update both its workflow declaration and the README's reusable-workflow inputs table; if there is a corresponding CLI flag, also update the separate local options table. [documentation-triage-20261207T195004-jay-flowers, documentation-20261208T194901-jay-flowers]
Review the inputs table against `on: workflow_call: inputs:` rather than assuming that documenting `--profiles-dir` also makes the `profiles-dir` workflow input discoverable. [documentation-triage-20261207T195004-jay-flowers, documentation-20261208T194901-jay-flowers]
When the accepted secret format changes, search for every use of the secret name and update the workflow description, error messages, README, and governing OpenSpec scenarios together; PR #82 left an unarchived `enmaas-provider` scenario describing the old JSON-only failure condition. [documentation-20261208T192703-jay-flowers]
When the provider or default model changes, tell consumers to re-record their baselines in the same README section that teaches baseline recording: PR #50's Vertex AI Claude to EnMaaS GLM migration made old scores and costs incomparable, but the upgrade instruction appeared only in the OpenSpec proposal. [documentation-20261207T190329-jay-flowers]

Triage documentation impact by whether the documented consumer or operator contract changes, not whether an internal driver API is exported or touches workflow executions. [documentation-20261207T185129-jay-flowers, documentation-triage-20261207T232113-jay-flowers]
Defaulted internal fields such as `onEvent` and `stopTimeout`, helper exports, and the server-cwd fix in PR #49 did not require README or AGENTS updates because the documented behavior remained accurate. [documentation-20261207T185129-jay-flowers, documentation-triage-20261207T232113-jay-flowers]
Keep design rationale in `specs/` or the tactical `openspec/changes/<name>/` artifacts; the repo's OpenSpec deltas use bare `### Requirement:` headings and GIVEN/WHEN/THEN scenarios without FR-ID lines or allocation headers. [documentation-20261207T185129-jay-flowers, documentation-triage-20261207T232113-jay-flowers]

For documentation issue triage, scan `gh issue list --state open` and match titles: the repository has no labels, so an empty `docs`, `blog`, or `tutorial` label query does not establish that there is no tracking issue. [content-pipeline-20261210T162701-jay-flowers, documentation-20261207T161123-jay-flowers]
Check `AGENTS.md` for scoring coverage and `README.md` for local and workflow options before filing a plain unlabeled issue; existing unlabeled examples include #93 for profile-format docs and #98 for the `--baseline` cross-reference. [documentation-20261207T161123-jay-flowers, content-pipeline-20261210T162701-jay-flowers]
