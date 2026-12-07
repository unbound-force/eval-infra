# Tasks: Start the OpenCode server in the fixture's workdir

## 1. Driver

- [x] 1.1 Add `withCwd` to `driver/workdir.ts`.
- [x] 1.2 Start the server inside `withCwd(this.projectDir, ...)` in `OpencodeDriver.start()`.

## 2. Tests

- [x] 2.1 [P] `withCwd` runs in the directory and restores the cwd, also on a throw (`__tests__/workdir.test.ts`).
- [x] 2.2 [P] `start()` launches a fake `opencode` in the project directory (`__tests__/opencode-driver.test.ts`). It fails without 1.2.

## 3. Verify

- [x] 3.1 `bun test` and `bun run typecheck`.
- [x] 3.2 zero-dot-force/bump-bot's reviewer evals, run against this driver, see their evidence.
