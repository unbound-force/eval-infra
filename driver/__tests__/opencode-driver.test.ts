/**
 * Unit tests for opencode-driver.ts.
 *
 * Tests cover:
 * - start() launching `opencode serve` in the project directory, so a
 *   command template's !`cmd` runs against the project, not the
 *   directory the driver was started from
 */

import { afterEach, describe, expect, test } from "bun:test"
import { chmodSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"
import { OpencodeDriver } from "../opencode-driver.ts"
import { withEnv } from "../workdir.ts"

const dirs: string[] = []

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe("OpencodeDriver.start", () => {
  test("launches opencode serve in the project directory", async () => {
    // A fake opencode that records where it was started, announces a
    // server nothing listens on, and waits to be stopped.
    const bin = tempDir("eval-fake-opencode-")
    const record = join(bin, "cwd")
    writeFileSync(
      join(bin, "opencode"),
      `#!/usr/bin/env bash\npwd > "${record}"\necho "opencode server listening on http://127.0.0.1:9"\nexec sleep 30\n`,
    )
    chmodSync(join(bin, "opencode"), 0o755)
    const project = tempDir("eval-project-")
    const before = process.cwd()

    const driver = new OpencodeDriver({ projectDir: project, port: 9, timeout: 5_000, logFormat: "json" })
    await withEnv({ PATH: `${bin}${delimiter}${process.env.PATH}` }, async () => {
      // The health check fails against the fake; where it started is the point.
      await driver.start().catch(() => {})
      await driver.stop()
    })

    expect(realpathSync(readFileSync(record, "utf-8").trim())).toBe(realpathSync(project))
    expect(process.cwd()).toBe(before)
  })
})
