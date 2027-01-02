# Proposal: Support OpenCode v2 servers in the eval driver

## Why

The driver only speaks the v1 server protocol, through
`@opencode-ai/sdk/v2` (the v1 server's SDK despite its path), so no
eval can run on an OpenCode v2 server. The first real run of
unbound-force's `council-v2` job failed before the council started:
`Timeout waiting for server to start after 30000ms`, because the SDK's
startup gate waits for a line starting `opencode server listening`
while v2.6.6 prints `server listening on http://…`
(unbound-force/unbound-force#1858, eval-infra#172).

The gap is wider than startup. v2 requires a sign-in the driver never
performs, serves its API under `/api/…` while the old paths return the
web page with status 200 (so v1 calls appear to succeed), and replaces
the question routes with form routes. Unbound-force needs to eval
against v2 servers; the driver must speak both protocols.

## What Changes

- The driver picks v1 or v2 support from the version of the `opencode`
  binary on PATH, before starting a server, and fails closed on a
  version it cannot map.
- On v2 the driver starts `opencode serve` itself, listening on
  loopback only: it parses the v2 readiness line, captures the
  password the server prints, signs in with HTTP basic auth as
  `opencode`, and stops the server with the port freed —
  re-signaling as on v1, escalating to SIGKILL at `stopTimeout`,
  logging and returning rather than hanging if the port stays busy.
  The password never appears in logs, errors, or stored artifacts.
- On v2 the driver makes its calls under `/api/…` (health, config,
  tools, session create, command run, event stream, session messages,
  session children), detects command completion from v2's events, and
  answers questions through v2's form-reply routes and permissions
  through v2's permission-reply route. A response that isn't a 2xx
  status or isn't JSON — the web page an old path returns, a 401
  error body — fails with a clear error.
- The trajectory and token capture produce the same
  `Trajectory`/`TokenData` records from v2's messages and events as
  from v1's, so assertions and scoring don't branch on the version.
- `judge.ts` starts its own server through the same version selection.
- `plugin-deps.ts` pre-installs the plugin package the started
  server's version installs: `@opencode-ai/plugin` on v1,
  `@opencode/plugin` on v2, at the binary's version.
- The v2 packages (`@opencode/sdk`, `@opencode/client`) are pinned
  exactly to the v2 binary under test (2.6.6). No v1 pin, threshold,
  or scoring rule changes.
- CI gains a job that starts a real, pinned v2 server with no model
  calls and drives it through start, sign-in, session create, and
  stop; a self-test fixture also runs end to end on v2 where a model
  key is available.
- A v2 server that fails to start reports its captured output —
  held in a buffer bounded at 64 KiB while it runs — in the error,
  not just a timeout.

## Capabilities

### New Capabilities
- None.

### Modified Capabilities
- `driver`: the driver works with OpenCode v2 servers alongside v1,
  choosing the protocol from the binary's version, with identical
  trajectory, usage, and interaction records on both.

## Impact

- `driver/opencode-driver.ts` (version selection, v2 server
  lifecycle and sign-in, v2 transport), `driver/trajectory.ts`,
  `driver/token-capture.ts`, `driver/judge.ts`,
  `driver/plugin-deps.ts`.
- `driver/package.json`: v2 packages added, pinned exactly to 2.6.6;
  the `@opencode-ai/sdk` v1 pin is untouched.
- `driver/__tests__/`: tests against payloads recorded from a real
  2.6.6 server, alongside the existing fake-binary tests.
- `.github/workflows/`: a pinned-v2 smoke job, and a v2 self-test
  run; the existing v1 self-test is unchanged.
- `README.md` and `AGENTS.md`: run-it-locally pins, the
  reusable-workflow Inputs table, and the key-deps line cover the
  2.6.6 pin alongside 1.18.11.
- Consumers (`run-eval.ts`, assertions, scoring, answer keys) need no
  changes: the driver's public surface and the stored record shapes
  are the same on both versions.

## Constitution Alignment

Assessed against the Unbound Force org constitution.

### I. Autonomous Collaboration

**Assessment**: N/A

Run records and summaries don't change shape; the driver states which
protocol it chose in its own logs.

### II. Composability First

**Assessment**: PASS

No new inputs for consumers. Version selection is automatic from the
binary on PATH, and every existing option keeps its default. The
reusable workflow's `opencode-version` input already exists.

### III. Observable Quality

**Assessment**: PASS

A v2 run is no longer a bare timeout: startup failures carry the
server's output, and a non-JSON response is named as such instead of
surfacing as a confusing parse error. The stored trajectory, usage,
and interaction records mean the same thing on both versions.

### IV. Testability

**Assessment**: PASS

The v2 protocol is tested against payloads recorded from a real
2.6.6 server, extending the fake-binary pattern the v1 tests already
use. CI exercises a real pinned v2 server with no model calls.

### V. Security by Default

**Assessment**: PASS

The v2 password is a credential: the server listens on loopback
only, the driver captures it from the server's own stdout, uses it
only for its own requests, and MUST NOT log or store it. No new
inputs run with elevated trust.
