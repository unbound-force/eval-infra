# Tasks: Stop each fixture's server before the next starts

## 1. Driver

- [x] 1.1 `isListening(host, port)` in `driver/opencode-driver.ts`.
- [x] 1.2 `stop()` re-signals until the port is free or `stopTimeout` passes; `stopTimeout` in `DriverOptions`.

## 2. Tests

- [x] 2.1 `stop()` re-signals a fake `opencode` that ignores the first SIGTERM, and its port is free afterwards (`__tests__/opencode-driver.test.ts`). It fails without 1.2.

## 3. Verify

- [x] 3.1 `bun test` and `bun run typecheck`.
- [x] 3.2 zero-dot-force/bump-bot's eight reviewer fixtures, run against this driver, all start their servers.
