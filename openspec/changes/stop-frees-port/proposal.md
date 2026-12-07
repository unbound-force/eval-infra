# Proposal: Stop each fixture's server before the next starts

## Why

`OpencodeDriver.stop()` calls the SDK's `close()`, which sends one SIGTERM and returns without waiting. opencode 1.19.0 can miss that signal while it shuts down a session that has just gone idle: the server keeps running, reparented to init, and keeps port 4096. Every later fixture then fails at start with `Server exited with code 1` (`ServeError`), because its server can't bind the port.

zero-dot-force/bump-bot's reviewer evals hit this in two of three local runs: the first one or two fixtures passed, and the rest failed without reaching the model. The orphaned server had no open connections and exited at once on a second SIGTERM.

## What Changes

- `stop()` waits until nothing accepts connections on the server's port. It re-sends SIGTERM (through `close()`) every 3 seconds while the port is busy.
- After `stopTimeout` (default 30 s, a new `DriverOptions` field) it logs that the server is still running and returns, so the fixture's own result stands. The next fixture's start then fails with the SDK's error, as it does today.
- `isListening(host, port)`, exported for the test.

## Capabilities

### New Capabilities
- None.

### Modified Capabilities
- `driver`: a fixture's server has stopped, and its port is free, before the next fixture starts.

## Impact

- `driver/opencode-driver.ts` and `driver/__tests__/opencode-driver.test.ts`.
- `stop()` takes up to `stopTimeout` longer when a server is slow to exit. A server that exits on the first signal costs one connection attempt.

## Constitution Alignment

Assessed against the Unbound Force org constitution.

### I. Autonomous Collaboration

**Assessment**: N/A

Run records and summaries don't change.

### II. Composability First

**Assessment**: PASS

No new inputs for consumers. `stopTimeout` has a default.

### III. Observable Quality

**Assessment**: PASS

A fixture's result reflects that fixture. Before, one missed signal turned every later fixture into an infrastructure failure that looked like a server crash.

### IV. Testability

**Assessment**: PASS

A test runs the driver against a fake `opencode` that serves its port and ignores the first SIGTERM. It fails without the change.

### V. Security by Default

**Assessment**: N/A

No change to what runs or what it can reach.
