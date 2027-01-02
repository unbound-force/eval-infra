import { afterEach, describe, expect, test } from "bun:test"
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"

import {
  inlineConfig,
  OpencodeDriver,
  type DriverServerOptions,
} from "../opencode-driver.ts"
import { withEnv } from "../workdir.ts"

// ── Hermetic version probe ───────────────────────────────────

/** Temp dirs holding fake `opencode` binaries; removed after each test. */
const dirs: string[] = []

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/**
 * A temp dir holding a fake `opencode` that answers `--version` with a
 * v1 release. start() probes the binary's version before any server
 * starts (DRV-FR-001) and CI runners have no `opencode` on PATH, so
 * these wiring tests prepend the fake — the same hermetic pattern as
 * opencode-driver.test.ts. Any mapped major serves; the sentinel
 * factory stops start() before a real server could matter.
 */
function fakeVersionProbeDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "eval-inline-config-"))
  writeFileSync(
    join(dir, "opencode"),
    `#!/usr/bin/env bash\ncase "$1" in --version) echo "1.18.11"; exit 0;; esac\nexit 1\n`,
  )
  chmodSync(join(dir, "opencode"), 0o755)
  dirs.push(dir)
  return dir
}

test("inlineConfig passes a profile's override to the server, nothing when unset", () => {
  expect(inlineConfig(undefined)).toBeUndefined()
  expect(inlineConfig("")).toBeUndefined()
  expect(inlineConfig('{"agent":{"divisor-guard":{"temperature":0.7}}}')).toEqual({ agent: { "divisor-guard": { temperature: 0.7 } } })
  expect(() => inlineConfig("[]")).toThrow("must hold a JSON object")
  expect(() => inlineConfig("{")).toThrow()
})

describe("server config wiring", () => {
  test("start() hands the parsed OPENCODE_CONFIG_CONTENT to the server factory", async () => {
    const previous = process.env.OPENCODE_CONFIG_CONTENT
    process.env.OPENCODE_CONFIG_CONTENT = JSON.stringify({
      agent: { "divisor-guard": { temperature: 0.7 } },
    })
    const captured: DriverServerOptions[] = []
    const bin = fakeVersionProbeDir()
    try {
      const driver = new OpencodeDriver({
        projectDir: ".",
        // The stub records what start() constructed, then throws so the
        // health check (and a real server) never runs.
        serverFactory: async (options) => {
          captured.push(options)
          throw new Error("sentinel: stop before health check")
        },
      })
      await withEnv({ PATH: `${bin}${delimiter}${process.env.PATH}` }, async () => {
        await expect(driver.start()).rejects.toThrow("sentinel: stop before health check")
      })
    } finally {
      if (previous === undefined) delete process.env.OPENCODE_CONFIG_CONTENT
      else process.env.OPENCODE_CONFIG_CONTENT = previous
    }

    // The config wiring under test: if start() stops passing
    // inlineConfig(process.env.OPENCODE_CONFIG_CONTENT) to the factory,
    // captured.config becomes undefined and this test fails.
    expect(captured).toHaveLength(1)
    expect(captured[0]).toMatchObject({
      hostname: "127.0.0.1",
      port: 4096,
      config: { agent: { "divisor-guard": { temperature: 0.7 } } },
    })
  })

  test("start() passes no config when OPENCODE_CONFIG_CONTENT is unset", async () => {
    const previous = process.env.OPENCODE_CONFIG_CONTENT
    delete process.env.OPENCODE_CONFIG_CONTENT
    const captured: DriverServerOptions[] = []
    const bin = fakeVersionProbeDir()
    try {
      const driver = new OpencodeDriver({
        projectDir: ".",
        serverFactory: async (options) => {
          captured.push(options)
          throw new Error("sentinel: stop before health check")
        },
      })
      await withEnv({ PATH: `${bin}${delimiter}${process.env.PATH}` }, async () => {
        await expect(driver.start()).rejects.toThrow("sentinel: stop before health check")
      })
    } finally {
      if (previous !== undefined) process.env.OPENCODE_CONFIG_CONTENT = previous
    }

    expect(captured).toHaveLength(1)
    expect(captured[0].config).toBeUndefined()
  })
})
