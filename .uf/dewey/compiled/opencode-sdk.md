---
topic: opencode-sdk
tier: draft
compiled_at: 2026-12-28T10:19:20Z
compiled_by: dewey-distill-auto
synthesis_model: gpt-6.2-sol
sources:
  - opencode-sdk-20261207T161130-jay-flowers
  - opencode-sdk-20261207T185122-jay-flowers
  - opencode-sdk-20261207T185126-jay-flowers
  - opencode-sdk-20261207T185132-jay-flowers
  - opencode-sdk-20261207T232107-jay-flowers
---

# opencode-sdk

## Pass profile overrides explicitly

`createOpencodeServer` defaults its `config` option to `{}` and uses that option to replace `OPENCODE_CONFIG_CONTENT` in the child’s environment, so setting the environment variable alone silently drops all profile overrides [opencode-sdk-20261207T161130-jay-flowers]. The server can start healthy and runs can complete normally on default settings, so startup and completion checks do not catch the problem [opencode-sdk-20261207T161130-jay-flowers]. Pass the parsed value as `config`, as the eval-infra driver did with `inlineConfig(OPENCODE_CONFIG_CONTENT)` [opencode-sdk-20261207T161130-jay-flowers]. To verify that profiles took effect, record the resolved per-agent temperature and model for each run and compare settings digests across repetitions [opencode-sdk-20261207T161130-jay-flowers].

## Set the server working directory at spawn time

In `@opencode-ai/sdk` v1.18.x, the v2 `createOpencodeServer` implementation calls cross-spawn synchronously, before the first `await`, and passes no `cwd` option, so `opencode serve` inherits the caller’s `process.cwd()` at call time [opencode-sdk-20261207T185122-jay-flowers, opencode-sdk-20261207T185132-jay-flowers]. The client’s `directory` option does not change the server’s working directory: server-side relative operations, including command-template shell expansions, run in the server’s working directory rather than the session directory [opencode-sdk-20261207T185122-jay-flowers, opencode-sdk-20261207T185126-jay-flowers]. In eval-infra, this caused all eight fixtures to read empty evidence through `` !`cat evidence.md` `` even though their sessions pointed at fixture workdirs [opencode-sdk-20261207T185126-jay-flowers].

To launch the server in the fixture directory, save `process.cwd()`, change to the target directory, call `createOpencodeServer`, and restore the original directory in `finally`; only the synchronous spawn needs the temporary directory [opencode-sdk-20261207T185122-jay-flowers, opencode-sdk-20261207T185126-jay-flowers]. Document the helper as sequential-only: changing directories affects the whole process, and overlapping wrappers can interfere with restoration [opencode-sdk-20261207T185126-jay-flowers].

## Readiness and shutdown

In SDK 1.18.11, `createOpencodeServer` launches `opencode serve --hostname=... --port=...` and extracts the returned URL from a stdout line beginning with `opencode server listening`, using `/on\s+(https?:\/\/[^\s]+)/` [opencode-sdk-20261207T185132-jay-flowers, opencode-sdk-20261207T232107-jay-flowers]. The regex can accept a string such as `http://:4096` that the URL constructor rejects [opencode-sdk-20261207T232107-jay-flowers].

On startup timeout the SDK stops the child; the returned `close()` clears startup bookkeeping and calls `stop(proc)` [opencode-sdk-20261207T185122-jay-flowers, opencode-sdk-20261207T232107-jay-flowers]. Repeated `close()` calls are safe because `stop(proc)` no-ops once `proc.exitCode` or `proc.signalCode` is non-null [opencode-sdk-20261207T232107-jay-flowers]. The SDK does not expose the child process handle, so consumers cannot wait for exit or send `SIGKILL` through it; probing the port is the available way to observe that the server is no longer listening [opencode-sdk-20261207T232107-jay-flowers].

## Test startup without a real server

Put a fake `opencode` script on `PATH` that records `pwd`, prints `opencode server listening on http://127.0.0.1:<port>`, and then uses `exec` to replace itself with `sleep` [opencode-sdk-20261207T185132-jay-flowers]. The banner lets `createOpencodeServer` resolve without a listening server, so the driver’s own health check fails fast with `ECONNREFUSED` [opencode-sdk-20261207T185132-jay-flowers]. Using `exec` preserves the child PID so `server.close()` can kill the sleeper; this pattern was verified in eval-infra PR #49 in `driver/__tests__/opencode-driver.test.ts` [opencode-sdk-20261207T185132-jay-flowers].
