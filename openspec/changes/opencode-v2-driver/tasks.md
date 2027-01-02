# Tasks: Support OpenCode v2 servers in the eval driver

<!--
  [P] marks tasks eligible for parallel execution. Add [P] when a
  task: (a) touches different files from other [P] tasks in the
  same group, (b) has no dependency on prior tasks in the group,
  (c) can safely execute without ordering constraints.
  Unmarked tasks run sequentially first, then [P] tasks in parallel.
-->

## 1. Record v2 ground truth

- [x] 1.1 Install `opencode-ai@2.6.6` in an isolated prefix and
  record, from the real binary, the readiness line, the password
  line, `/openapi.json`, and live payloads for: session busy and
  idle events, a form ask, a permission ask, usage events, session
  messages, and session children. Commit them under
  `driver/__tests__/fixtures/v2/` with a README naming what each
  recording is. Verify: the files exist and the README lists each.
- [x] 1.2 Observe what a 2.6.6 server installs into its config
  directories on startup (package and version) and whether
  `OPENCODE_CONFIG_CONTENT` reaches it. Record the findings as
  comments in `driver/plugin-deps.ts`. Verify: the comments state
  the observed package, version, and config behavior.

## 2. Version detection and the v2 transport

- [x] 2.1 Extract the `opencode --version` parsing in
  `driver/plugin-deps.ts` (`opencodeVersion`) into a shared helper
  that maps a binary to major 1 or 2 and throws, naming the binary
  and its version, on anything else. Both `plugin-deps.ts` and
  `opencode-driver.ts` use it. Verify: unit tests over fake
  `--version` outputs (1.18.11, 2.6.6, missing, garbage) pass in
  `driver/__tests__/plugin-deps.test.ts`.
- [x] 2.2 Refactor `driver/opencode-driver.ts` so the version's
  operations (health, config, tools, session create, command, event
  stream, messages, children, question reply and reject, permission
  reply) sit behind one internal transport interface, with the v1
  implementation extracted from today's client calls. Pure
  refactor: no behavior change. Verify: `cd driver && bun test` and
  `bun run typecheck` pass with no pre-existing test modified.
- [x] 2.3 Implement the v2 server lifecycle in
  `driver/opencode-driver.ts`: spawn `opencode serve` in the project
  directory, listening on loopback only (failing a start that
  would bind beyond localhost), gate on a line starting
  `server listening on`, capture stdout and stderr through a live
  buffer bounded at 64 KiB, put the captured output
  (truncation-marked, every password occurrence redacted) in
  startup errors (exit and timeout cases), and stop with the
  port-freed contract plus SIGKILL at `stopTimeout`, logging and
  returning rather than hanging if the port stays busy. Verify:
  fake-v2-binary tests in `driver/__tests__/opencode-driver.test.ts`
  cover start, loopback-only enforcement, clean stop,
  exit-with-error output, and hang-timeout output.
- [x] 2.4 Add `@opencode/client` and any needed v2 packages to
  `driver/package.json`, exact-pinned to 2.6.6 (`bun install`),
  and implement the v2 transport: basic auth as `opencode` with the
  password captured from the spawn's stdout, and one shared
  response-validation wrapper that fails a non-2xx status or
  non-JSON response with the status, method, path, content type,
  and a bounded body prefix (at most 4 KiB). Update the key-deps
  line in `AGENTS.md`. Verify: a test feeds the wrapper the
  old-path web page (HTML, status 200) and a 401 JSON error body
  and gets the clear error; the password appears in no log line or
  error the test can capture.
- [x] 2.5 Update `README.md` for v2 support: the run-it-locally pins
  and the reusable-workflow Inputs table note that
  `opencode-version` accepts a 2.x pin (2.6.6) alongside 1.18.11
  (the `AGENTS.md` key-deps line rides with 2.4). Verify: README no
  longer reads as 1.18.11-only.

## 3. Sessions and interactions on v2

- [x] 3.1 Implement v2 session create and command run in
  `driver/opencode-driver.ts`, detecting completion from recorded
  v2 events with the same busy-then-idle rule v1 follows. Verify: a
  fake v2 server serving the recorded events completes a command
  in `driver/__tests__/opencode-driver.test.ts`.
- [x] 3.2 Implement question answering on v2 in
  `driver/opencode-driver.ts`: scripted replies through the
  form-reply route for the run's session and any other session,
  bail rejection, and plugin-mode recording with the
  `questionTimeoutMs` reject. Verify: tests against recorded
  payloads cover answered, bailed, child-session, and timed-out
  questions.
- [x] 3.3 Implement permission answering on v2 in
  `driver/opencode-driver.ts`: scripted auto-approval and
  plugin-mode rejection with recording. Verify: tests cover both
  modes through the v2 reply route.

## 4. Records parity

- [x] 4.1 Extend `driver/trajectory.ts` so `collectTrajectory`
  walks v2's messages and children routes and normalizes the
  payloads into the existing `SessionMessages` shape, leaving
  `extractTrajectory` untouched. Verify: a test feeds the recorded
  v2 payloads through `driver/__tests__/golden`-style comparison
  and asserts the expected `Trajectory` fields.
- [x] 4.2 Extend `driver/token-capture.ts` to take token and cost
  data from recorded v2 usage events. Verify: a test asserts the
  populated `TokenData` fields from the recordings.

## 5. Judge and plugin pre-install on v2

- [x] 5.1 [P] Route `driver/judge.ts` through the version-selected
  server start and transport (its own instance, ephemeral port),
  removing the direct `@opencode-ai/sdk/v2` import. Verify:
  `driver/__tests__/judge.test.ts` covers a judge call against a
  fake v2 server.
- [x] 5.2 [P] Make `driver/plugin-deps.ts` install the detected
  version's plugin package: `@opencode/plugin@<version>` on v2,
  `@opencode-ai/plugin@<version>` unchanged on v1. Verify:
  `driver/__tests__/plugin-deps.test.ts` asserts the installed spec
  for a 2.6.6 and a 1.x fake binary.

## 6. CI

- [x] 6.1 Add a gated smoke test, `driver/__tests__/v2-smoke.test.ts`,
  that skips unless `opencode --version` reports 2.x and otherwise
  drives a real server — start, sign in, create a session, stop —
  asserting the port is freed, with no model call. Verify:
  `bun test` runs it green against a locally installed 2.6.6 and
  skips cleanly without one.
- [x] 6.2 [P] Add a v2 smoke job to `.github/workflows/ci.yml` that
  installs `opencode-ai@2.6.6`, runs `bun install` and the smoke
  test in `driver/`, and pins the binary and packages in one place
  with a comment tying them together. Verify: the job is green on
  the PR.
- [x] 6.3 [P] Add a v2 self-test call to
  `.github/workflows/ci_self_test.yml`: a second eval job pinned to
  `opencode-version: '2.6.6'` running the `driver-smoke` fixture,
  behind the same scope and model-key guards as the v1 run, which
  stays unchanged. Verify: the job is green on the PR; if it
  cannot run without a model key, say so in the PR and leave this
  item open (eval-infra#172's escape hatch).

## 7. Verify

- [x] 7.1 `cd driver && bun test` and `bun run typecheck`: the full
  suite passes with no pre-existing test modified — v1 behaves as
  before.
- [ ] 7.2 `.eval/run.sh` end to end on a v1 binary still exits 0.
- [ ] 7.3 The v1 self-test job in CI is green on the PR with its
  pin unchanged (`1.18.11`).
- [ ] 7.4 The v2 smoke job is green in CI, and the v2 self-test run
  either passes or the PR states why it cannot and the item stays
  open.

## Workflow follow-up

- In unbound-force (after this merges): move `EVAL_DRIVER_SHA` in
  `.eval/lib/pins.sh` to the merged commit, and move the
  `council-v2` job's auto-question pin past its 2026-10-31 commit
  (v2 support arrived in v0.5.0).
  unbound-force/unbound-force#1858 closes when that job passes on
  `main`.
- Archive this change after the project's review requirements are
  satisfied.
