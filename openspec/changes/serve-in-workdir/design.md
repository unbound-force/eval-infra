# Design: Start the OpenCode server in the fixture's workdir

## Context

The SDK's `createOpencodeServer` spawns `opencode serve` with `cross-spawn` and no `cwd` option, so the child inherits the driver's cwd. The SDK has no option to set it.

## Goals / Non-Goals

### Goals
- `opencode serve` starts in the fixture's project directory.
- No change for fixtures without a setup script.

### Non-Goals
- Changing how opencode resolves directories. A server started where the session points is enough.
- Spawning the server ourselves instead of through the SDK.

## Decisions

- **`withCwd` around `createOpencodeServer`.** The SDK spawns synchronously when called, so the child gets the cwd set at that moment. The helper restores the cwd in `finally`, the same shape as `withEnv`. Fixtures run one at a time, so a process-wide cwd change for the length of the server start is safe.
- **Keep the SDK.** Spawning `opencode serve` directly would duplicate its startup parsing and timeout handling.

## Risks / Trade-offs

- `process.chdir` is process-wide. Anything running concurrently during the server start would see the fixture's directory. The driver runs fixtures sequentially, so nothing does.
