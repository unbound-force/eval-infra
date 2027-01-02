# Design: Support OpenCode v2 servers in the eval driver

## Context

The driver talks to the server through `@opencode-ai/sdk/v2` — the
v1 server's SDK despite its path. `createOpencodeServer` spawns
`opencode serve`, gates readiness on a line starting `opencode
server listening`, and the client calls v1 routes (`/session`,
`/event`, `/global/health`, `question.reply`, `permission.reply`).
`stop()` re-signals until the port is free (the `stop-frees-port`
contract). The judge imports the same SDK; `plugin-deps.ts`
pre-installs `@opencode-ai/plugin` at the binary's version.

Against `@opencode/cli@2.6.6` (checked in an isolated prefix, issue
#172) none of that holds: the readiness line is `server listening on
http://…`; the server prints a password and returns 401 on `/api/*`
without it, with HTTP basic auth as `opencode` working; the same
kinds of calls live under `/api/…` while the old paths return the
web page with status 200; question routes are gone, replaced by form
routes (`/api/form`, `/api/session/{id}/form/{formID}/reply`);
permissions reply at `/api/session/{id}/permission/{requestID}/reply`.

The v2 packages on npm (checked on the registry): `@opencode/sdk`
is an in-process host that "executes Server's assembled HTTP router
in memory, opening no listener" — it cannot produce the real binary,
its printed password, or its startup output; `@opencode/client` is
the generated HTTP client; `@opencode/plugin@2.6.6` is the v2 plugin
package. All exist at 2.6.6, the version of the binary under test.

## Goals / Non-Goals

### Goals

- One `OpencodeDriver` public surface that works on both majors,
  selected automatically from the binary on PATH.
- The stored records (`Trajectory`, `TokenData`, interactions) mean
  the same thing on both versions.
- Every v2 response is validated as JSON before use; the old-path
  web page can never masquerade as success.
- Startup failures and non-JSON responses fail with errors that name
  what happened and carry the evidence.
- No new inputs for consumers; the v1 path is byte-for-byte the
  current behavior.

### Non-Goals

- Changing any v1 pin, threshold, scoring rule, or answer-key
  semantics (out of scope per the issue).
- Supporting the in-process `@opencode/sdk` host. The driver tests
  real servers; the host never opens a listener.
- Supporting majors other than 1 and 2, or matching a client to a
  server of a different major (fail closed instead).
- Renaming, versioning, or restructuring the v1 SDK path.

## Decisions

1. **Version detection from `opencode --version` at start().**
   The driver runs the binary it would launch with `--version`, maps
   1.x → v1 and 2.x → v2, and fails closed with the binary's name
   and version otherwise. `plugin-deps.ts` already parses this
   output (`opencodeVersion`), so the parsing is shared. Probing the
   server after startup can't decide it: a v1 SDK start against a
   v2 binary dies at the readiness gate (the `council-v2` failure),
   and old v1 routes answer 200 with HTML on v2.

2. **The driver owns the v2 spawn; the v1 SDK path is untouched.**
   On v2 the driver itself spawns `opencode serve` in the project
   directory (the `withCwd` pattern), listening on loopback only —
   a start that would bind beyond localhost fails (DRV-FR-002) —
   capturing stdout and stderr through a buffer bounded while it
   runs. It needs what the in-process SDK can never give: the real
   pinned binary, the printed password, and the startup output
   that DRV-FR-009 puts in errors. This reverses
   `serve-in-workdir`'s "keep the SDK" for v2 only — the startup
   parsing and timeout handling that decision avoided duplicating
   are now required behavior, and they live in one place on the
   v2 path.

3. **One driver, an internal protocol seam.** The public surface
   (`start`, `stop`, `createSession`, `runCommand`,
   `getTrajectory`, `listAgents`, `interactions`) is unchanged.
   Internally the version-selected operations — health, config,
   tools, session create, command, event stream, messages,
   children, question/form reply and reject, permission reply —
   sit behind a narrow transport interface with two
   implementations. Consumers stay version-blind. Two driver
   classes was rejected: every consumer would branch on version,
   and record parity would leak into assertions and scoring.

4. **v2 HTTP through `@opencode/client`, exact-pinned to the
   binary's version, behind a response-checking wrapper.** The
   generated client encodes the route and payload shapes of the
   server version under test, which is why it's pinned at 2.6.6
   next to the workflow's `opencode-ai@2.6.6` install (the
   same coupling `ci_self_test` already documents for the v1 SDK).
   Every response passes one shared validation step: a non-2xx
   status, or content that isn't JSON, fails with the status,
   method, path, content type, and a bounded body prefix
   (DRV-FR-003). Where the generated client
   can't express a call — SSE streaming in particular — a thin
   `fetch` wrapper with the same validation serves that call.
   Raw-fetch-everything was rejected: it duplicates the route
   knowledge the client already encodes.

5. **Sign-in: capture the password from stdout, basic auth as
   `opencode`, never log it.** The password is a credential the
   server itself prints; the driver buffers it from the spawn's
   stdout, sends it as the basic-auth password on every `/api`
   request, and keeps it out of logs, errors, and artifacts
   (DRV-FR-002). The exact stdout format is an open question
   resolved by recording the real binary.

6. **Trajectory and usage parity at the collection boundary.**
   `collectTrajectory`'s network walk is per-protocol; whatever v2's
   message and child payloads look like, a normalizer maps them
   into the existing `SessionMessages` shape, and the pure
   `extractTrajectory` stays untouched. `TokenCapture` gets the
   same treatment for v2 event payloads. A separate v2 extractor
   was rejected: two code paths to keep equivalent, with golden
   assertions drifting between them.

7. **`stop()` on v2 escalates to SIGKILL at the deadline.** The
   driver owns the process, so when `stopTimeout` passes with the
   port busy it sends SIGKILL (which cannot be missed) and waits
   briefly for the port before logging and returning — the
   `stop-frees-port` contract, made deterministic where the process
   is ours. The v1 path keeps its current behavior exactly.

8. **The judge uses the same seam.** `judge.ts` stops importing
   `@opencode-ai/sdk/v2` directly and starts its server through the
   version-selected path (its own instance, ephemeral port),
   keeping `session.prompt` and its parts reading.

9. **`plugin-deps.ts` picks the spec from the detected version.**
   The spec becomes `@opencode/plugin@<version>` when the binary is
   v2 and stays `@opencode-ai/plugin@<version>` on v1. The
   best-effort contract is unchanged (DRV-FR-008).

10. **Pins move together.** The v2 packages in `driver/package.json`
    are exact-pinned (2.6.6) and the CI jobs install
    `opencode-ai@2.6.6`; bumping one without the other is a
    deliberate, single-commit change, noted next to the existing
    pin comment in `ci_self_test.yml`.

## Risks / Trade-offs

- [Recorded payloads drift as 2.x minor versions change] → every
  pin is exact; the recordings are committed fixtures and a bump
  re-records them.
- [`@opencode/client`'s own description calls it a private
  generation target] → its API may shift between 2.x minors; the
  transport seam keeps its exposed surface thin and the per-call
  fetch fallback exists.
- [The password leaks into a log or error] → it is captured from
  stdout into a closed-over value, and a test asserts no log line
  or artifact contains it.
- [A call path bypasses the JSON check] → one shared wrapper owns
  every response; the non-JSON test feeds it the old-path web page.
- [v2 form routes differ from v1 question semantics] → the
  scripted answerer still matches question text to labels; the
  reply payload is recorded from the real server before the
  answering code is written; bail and done keep their meanings.
- [v2 event names and payloads are unknown at design time] → the
  first implementation phase records them from a real 2.6.6
  server, and the tests pin the recordings; completion stays the
  busy-then-idle rule, mapped by name.
- [A v2 server wedges despite SIGTERM and SIGKILL] → the
  log-and-return escape stays; the smoke job fails loudly on the
  busy port instead of hiding it.

## Open Questions

Deferrable to implementation; none changes the specs, the approach,
or the task breakdown — the first task records each from the real
2.6.6 binary.

1. The exact v2 readiness line and password line format on stdout.
2. The v2 event names and payload shapes for busy/idle status,
   question or form asks, permission asks, and usage updates.
3. The form-reply payload shape, versus v1's
   `answers: [[label]]`.
4. Whether v2 honors `OPENCODE_CONFIG_CONTENT`, and how a
   profile's `config_override` reaches a v2 server.
5. Whether v2's config-directory walk matches `plugin-deps`' v1
   model for the pre-install.
6. How the v2 session tree exposes children, for trajectory depth.
7. Whether the self-test fixture can run on v2 at all without a
   model key; if not, the PR says so and the issue's done-when
   item stays open.
