# Design: Stop each fixture's server before the next starts

## Context

The SDK's `createOpencodeServer` returns `{ url, close }`. `close()` calls `proc.kill()` once and doesn't expose the child process, so the driver can't wait on its exit or send SIGKILL.

## Goals / Non-Goals

### Goals
- The next fixture's server can bind its port.
- A server that exits on the first signal stops as fast as today.

### Non-Goals
- Finding why opencode misses the signal. That is opencode's to fix; the driver has to cope with it either way.
- Spawning the server ourselves to get SIGKILL. That would duplicate the SDK's startup parsing and timeout handling (as in `serve-in-workdir`).

## Decisions

- **The port, not the process, is the signal.** It's what the next fixture needs, and the SDK hides the process. A TCP connect to the URL's host and port answers it; a connect that times out counts as busy.
- **Re-send through `close()`.** The SDK's `stop()` skips a process that has already exited, so repeating `close()` is safe, and a second SIGTERM is what stopped the orphans seen.
- **Log, don't throw, at the deadline.** `stop()` runs in `run-eval.ts`'s `finally`; throwing there would replace the fixture's result with a shutdown error.

## Risks / Trade-offs

- Another process could take the port in the gap between the old server exiting and the next starting. That risk exists today.
- Something unrelated already listening on the port keeps `stop()` waiting the full timeout. The next fixture couldn't start there anyway.
