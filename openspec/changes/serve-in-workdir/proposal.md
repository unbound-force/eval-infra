# Proposal: Start the OpenCode server in the fixture's workdir

## Why

`OpencodeDriver.start()` starts `opencode serve` through the SDK's `createOpencodeServer`, which sets no working directory, so the server inherits the driver's. The client then points sessions at the fixture's project directory. Most of a session follows that directory. A command template's shell expansion (`` !`cmd` ``) doesn't: in opencode 1.19.0 it runs in the server process's cwd.

So for a fixture with a `setup:` workdir, `` !`cat file` `` reads from wherever the driver was launched, and the command silently gets the wrong content or none. zero-dot-force/bump-bot's reviewer evals hit this. Its command reads its input with `` !`cat evidence.md` ``, and all eight fixtures got an empty input. A marker `evidence.md` placed where the driver was launched was read instead. `opencode run --dir X` doesn't have the problem, because it runs in X.

unbound-force's own commands don't use `` !`...` `` today, so its evals aren't affected, but any command that does is.

## What Changes

- `withCwd(dir, fn)` in `driver/workdir.ts`, beside `withEnv`: runs `fn` with the process cwd set to `dir` and restores it.
- `start()` creates the server inside `withCwd(this.projectDir, ...)`, so `opencode serve` starts in the project directory. A fixture without a setup script has the fixture directory as its project directory, as before.

## Capabilities

### New Capabilities
- None.

### Modified Capabilities
- `driver`: the server for each fixture runs in that fixture's project directory.

## Impact

- `driver/opencode-driver.ts`, `driver/workdir.ts`, and tests for both.
- Commands that use `` !`...` `` now see the fixture's workdir. Nothing else in a run changes.

## Constitution Alignment

Assessed against the Unbound Force org constitution.

### I. Autonomous Collaboration

**Assessment**: N/A

Run records and summaries don't change.

### II. Composability First

**Assessment**: PASS

A command now behaves in an eval as it does under `opencode run --dir`, so consumers can eval their commands as they ship them.

### III. Observable Quality

**Assessment**: PASS

An eval now measures the command against the fixture's own inputs. Before, a command reading files through `` !`...` `` was measured against whatever was in the launch directory, with no sign of it in the results.

### IV. Testability

**Assessment**: PASS

A test starts the driver against a fake `opencode` on `PATH` that records its cwd; it fails without the fix. `withCwd` has its own tests, including restoring the cwd when `fn` throws.

### V. Security by Default

**Assessment**: PASS

A command's shell expansions no longer run against the directory the driver was launched from, usually the consumer's own checkout. They run against the fixture's isolated workdir instead.
