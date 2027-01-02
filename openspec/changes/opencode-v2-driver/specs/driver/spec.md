<!--
Requirement numbering allocation — capability `driver`, prefix DRV.
This change allocates DRV-FR-001 … DRV-FR-011, all ADDED below.
DRV-FR-012 and up stay reserved for future changes to this
capability. The sibling `reusable-workflow` capability (whose only
delta so far, the EnMaaS provider, lives in
openspec/changes/enmaas-provider) owns its own requirements and
allocates no DRV ids. No other capability uses the DRV prefix.
-->

# Spec Delta

## Purpose

Controls how the eval driver runs headless OpenCode sessions: server
lifecycle and sign-in, the protocol for each supported OpenCode major
version, session creation, command execution, question and permission
answering, and the trajectory and usage records a run stores.

## ADDED Requirements

### Requirement: Protocol selection from the binary's version

DRV-FR-001: Before starting a server, the driver MUST determine the
major version of the `opencode` binary it will run, and use the v1
protocol for a 1.x binary and the v2 protocol for a 2.x binary. A
binary whose version it cannot read or map MUST fail start, naming
the binary and its version, truncated to 256 characters with
control characters escaped.

#### Scenario: A v2 binary on PATH
- **GIVEN** an `opencode` binary reporting 2.6.6 first on PATH
- **WHEN** the driver starts
- **THEN** it speaks the v2 protocol: it signs in and makes its
  calls under `/api/…`

#### Scenario: A v1 binary on PATH
- **GIVEN** an `opencode` binary reporting 1.x first on PATH
- **WHEN** the driver starts
- **THEN** it uses the v1 protocol exactly as before, and the
  existing driver tests pass unchanged

#### Scenario: An unreadable version
- **GIVEN** a binary whose `--version` output is missing or maps to
  neither major
- **WHEN** the driver starts
- **THEN** start fails with an error naming the binary and its
  version

### Requirement: A v2 server starts, signs in, and stops

DRV-FR-002: On v2 the driver MUST start `opencode serve` in the
project directory, listening on loopback only, gate readiness on a
`server listening on` line, capture the printed password, sign in
with basic auth as `opencode`, and never log, store, or error any
occurrence of that password. A start that would bind beyond
localhost MUST fail. `stop()` MUST free the port: re-signal as on
v1, SIGKILL at `stopTimeout`, then log and return if the port
stays busy — bounded, never hanging.

#### Scenario: Sign in and stop
- **GIVEN** a pinned 2.6.6 server that prints its password on
  startup
- **WHEN** the driver starts and calls health, config, and tools
- **THEN** every call succeeds through `/api/…` with the captured
  password, and after `stop()` the port accepts no connections

#### Scenario: The server binds loopback only
- **GIVEN** a v2 server whose startup would bind beyond localhost
- **WHEN** the driver starts it
- **THEN** start fails — the password and the API never leave the
  machine

#### Scenario: The password stays out of the logs
- **GIVEN** a v2 server that prints its password
- **WHEN** the driver starts, runs, and logs
- **THEN** no log line, error, or stored artifact contains the
  password

#### Scenario: Readiness without a password line
- **GIVEN** a v2 binary that announces readiness but never prints
  a password
- **WHEN** the startup timeout passes
- **THEN** start fails with the redacted captured output, instead
  of hanging on unanswered 401s

#### Scenario: A wedged server cannot hang stop()
- **GIVEN** a v2 server whose port stays busy even after SIGKILL
- **WHEN** `stop()` completes
- **THEN** it logs and returns within its bounded wait — the run
  fails loudly on the busy port rather than hanging

### Requirement: v2 commands run through /api and v2 events

DRV-FR-003: On v2 the driver MUST make its calls under `/api/…`
(health, config, tools, session create, command run, event stream,
session messages, session children) and MUST detect command
completion from v2's events. A response that isn't a 2xx status,
or isn't JSON, MUST fail naming the status, method, path, content
type, and a body prefix of at most 4 KiB with control characters
escaped.

#### Scenario: A command runs to completion
- **GIVEN** a v2 session and a command sent to it
- **WHEN** the session reports busy and then idle on v2's events
- **THEN** the command is complete, with the same busy-then-idle
  rule the v1 events follow

#### Scenario: A non-JSON response fails clearly
- **GIVEN** a call whose response is the HTML web page an old path
  returns
- **WHEN** the driver reads the response
- **THEN** it fails with an error naming the method, path, and
  content type, saying the response is not JSON and carrying at
  most its first 4 KiB, control characters escaped — not a bare
  parse error

#### Scenario: A 401 JSON error fails clearly
- **GIVEN** a call the server answers with 401 and a JSON error
  body
- **WHEN** the driver reads the response
- **THEN** it fails naming the status, method, path, and content
  type — the JSON error body does not mask the auth failure

### Requirement: Questions are answered on v2

DRV-FR-004: In scripted mode the driver MUST answer a v2 question —
from the run's session or any other session on the server — with the
same answer matching, replying through v2's form-reply route, and
MUST reject on a bail match. In plugin mode it MUST record questions
and reject those unanswered past the configured timeout via v2's
routes.

#### Scenario: A scripted answer
- **GIVEN** scripted mode and a v2 question whose text matches an
  answer pattern
- **WHEN** the question is asked
- **THEN** the matched labels are sent through v2's reply route and
  the question is recorded as answered

#### Scenario: A bail match
- **GIVEN** scripted mode and a v2 question whose text matches a
  bail pattern
- **WHEN** the question is asked
- **THEN** it is rejected through v2's route and the run fails with
  the bail reason

#### Scenario: A plugin-mode question times out
- **GIVEN** plugin mode and a recorded v2 question older than the
  question timeout
- **WHEN** the driver checks it
- **THEN** it is rejected through v2's route and the run fails
  naming the question

### Requirement: Permissions are answered on v2

DRV-FR-005: On v2 the driver MUST reply to a permission ask through
`/api/session/{id}/permission/{requestID}/reply`: auto-approve in
scripted mode; in plugin mode reject and record every ask from any
session, so none can hang the run.

#### Scenario: Scripted auto-approval
- **GIVEN** scripted mode and a v2 permission ask
- **WHEN** the ask arrives
- **THEN** it is approved through the v2 reply route and the run
  continues

#### Scenario: Plugin-mode rejection
- **GIVEN** plugin mode and a v2 permission ask from any session
- **WHEN** the ask arrives
- **THEN** it is rejected through the v2 reply route and recorded in
  the run's permission asks

### Requirement: Trajectory and usage records are version-blind

DRV-FR-006: The trajectory and token capture MUST produce the same
`Trajectory` and `TokenData` records from a v2 run as from the
equivalent v1 run, so assertions and scoring need not know the
version. A field v2 does not supply reads as its zero value.

#### Scenario: Trajectory parity
- **GIVEN** v2 message payloads recorded from a real 2.6.6 server
  for a session and its children
- **WHEN** the trajectory is extracted
- **THEN** tool calls, root text, session count, per-session usage,
  and totals carry the same fields and meanings as a v1 trajectory
  of the same run

#### Scenario: Token and cost capture
- **GIVEN** v2 session and message events recorded from a real
  2.6.6 server
- **WHEN** the token capture takes its snapshot
- **THEN** input, output, reasoning, cache, and cost fields, turns,
  and tool-call counts are populated from v2's payloads

### Requirement: The judge runs on a v2 server

DRV-FR-007: `judge.ts` MUST start its server through the same
version selection and speak the selected protocol, so judging works
wherever the driver works, with no rubric or model-identifier
change.

#### Scenario: A judge call on v2
- **GIVEN** a 2.x `opencode` binary on PATH and a judge model
- **WHEN** a fixture is judged
- **THEN** the judge session is created, the prompt answered, its
  text parts read, and its server stopped with the port freed

### Requirement: Plugin pre-install covers the server's version

DRV-FR-008: The pre-install MUST install the plugin package the
started server's version installs, at that binary's version:
`@opencode-ai/plugin` for v1, `@opencode/plugin` for v2. Best-effort
behavior is unchanged: a failed pre-install is logged and the server
installs it itself.

#### Scenario: A v2 pre-install
- **GIVEN** a 2.6.6 binary on PATH and a config directory that needs
  an install
- **WHEN** the pre-install runs
- **THEN** `@opencode/plugin@2.6.6` is installed into that directory

#### Scenario: A v1 pre-install is unchanged
- **GIVEN** a 1.x binary on PATH and a config directory that needs
  an install
- **WHEN** the pre-install runs
- **THEN** `@opencode-ai/plugin` is installed at that binary's
  version, as today

### Requirement: A v2 server that fails to start reports its output

DRV-FR-009: When a v2 server fails to start — the binary exits, or
the timeout passes with no readiness line — the driver's error MUST
include the captured output: the last 64 KiB of stdout and stderr,
truncation-marked, every occurrence of the password redacted —
never only a timeout. The capture itself MUST stay bounded while
it runs — a buffer that keeps at most the last 64 KiB, never the
whole stream.

#### Scenario: The binary exits with an error
- **GIVEN** a binary that prints an error and exits during startup
- **WHEN** the driver starts it
- **THEN** the error contains the printed lines with every
  occurrence of the password redacted

#### Scenario: The binary hangs
- **GIVEN** a binary that prints lines but never announces readiness
- **WHEN** the startup timeout passes
- **THEN** the error names the timeout and carries the printed
  lines — every password occurrence redacted, last 64 KiB,
  truncation-marked

#### Scenario: Verbose output is bounded
- **GIVEN** a binary that prints more than 64 KiB before failing
- **WHEN** the driver reports the startup error
- **THEN** the captured output is the last 64 KiB with a marker
  naming the dropped byte count, held in a live buffer that never
  grew past 64 KiB

### Requirement: CI drives a real pinned v2 server

DRV-FR-010: The repository's CI MUST run a job that installs a
pinned v2 `opencode-ai` (2.6.6) and drives it — start, sign in,
create a session, stop — with no model call, failing when any step
fails or the port stays busy.

#### Scenario: The smoke job runs
- **GIVEN** a pull request touching the driver
- **WHEN** CI runs
- **THEN** the v2 smoke job installs 2.6.6, completes start, sign-in,
  session create, and stop, and asserts the port is freed

### Requirement: A self-test fixture runs end to end on v2

DRV-FR-011: Where CI supplies a model key, at least one self-test
fixture MUST run end to end against a pinned v2 server, in addition
to the unchanged v1 run, through the same reusable workflow and
scoring as the v1 run.

#### Scenario: The v2 self-test run
- **GIVEN** the self-test job with a model key and the 2.6.6 pin
- **WHEN** the fixture runs
- **THEN** the command completes on v2, questions are answered, the
  trajectory and usage are stored, and scoring succeeds

## MODIFIED Requirements

None. No requirement of an archived `driver` spec is modified: the
capability has no archived spec yet, and this change leaves every
v1 behavior untouched. Two prior decisions are scoped here, not
modified: `serve-in-workdir`'s keep-the-SDK rule still governs v1
(the v2 spawn reverses it for v2 only, per DRV-FR-002), and
`stop-frees-port`'s re-signal loop is unchanged on v1 while v2
adds the SIGKILL escalation DRV-FR-002 states.

## REMOVED Requirements

None.
