/**
 * Unit tests for opencode-driver.ts.
 *
 * Tests cover:
 * - start() launching `opencode serve` in the project directory, so a
 *   command template's !`cmd` runs against the project, not the
 *   directory the driver was started from
 * - stop() re-signalling a server that missed the first SIGTERM, so its
 *   port is free for the next fixture
 */

import { afterEach, describe, expect, test } from "bun:test"
import { chmodSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"
import { isListening, OpencodeDriver } from "../opencode-driver.ts"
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

/** A free TCP port on 127.0.0.1. */
async function freePort(): Promise<number> {
  const server = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data() {} } })
  const port = server.port
  server.stop(true)
  return port
}

/**
 * Write a fake opencode that serves its health endpoint on --port,
 * records its pid and the SIGTERMs it receives, and exits on SIGTERM
 * number `exitOn` (0: never).
 */
function fakeServer(bin: string, exitOn: number): { signals: string; pid: string } {
  const signals = join(bin, "signals")
  const pid = join(bin, "pid")
  writeFileSync(
    join(bin, "opencode"),
    `#!/usr/bin/env bun
const fs = require("node:fs")
const port = Number(process.argv.find((a) => a.startsWith("--port="))!.slice(7))
Bun.serve({ hostname: "127.0.0.1", port, fetch: () => Response.json({ healthy: true, version: "fake" }) })
fs.writeFileSync(${JSON.stringify(pid)}, String(process.pid))
let count = 0
process.on("SIGTERM", () => {
  count++
  fs.writeFileSync(${JSON.stringify(signals)}, String(count))
  if (count === ${exitOn}) process.exit(0)
})
console.log("opencode server listening on http://127.0.0.1:" + port)
`,
  )
  chmodSync(join(bin, "opencode"), 0o755)
  return { signals, pid }
}

/** Start a driver against the fake on `bin`, then stop it. */
async function startAndStop(bin: string, port: number, stopTimeout: number): Promise<string[]> {
  const logs: string[] = []
  const driver = new OpencodeDriver({ projectDir: tempDir("eval-project-"), port, timeout: 10_000, stopTimeout })
  ;(driver as unknown as { logFn: (m: string) => void }).logFn = (m) => logs.push(m)
  await withEnv({ PATH: `${bin}${delimiter}${process.env.PATH}` }, async () => {
    // start() may fail after launch (the fake has no full API); the
    // server it launched is what stop() has to clear.
    await driver.start().catch(() => {})
    expect(await isListening("127.0.0.1", port)).toBe(true)
    await driver.stop()
  })
  return logs
}

describe("OpencodeDriver.stop", () => {
  test("re-signals a server that ignores the first SIGTERM until its port is free", async () => {
    const bin = tempDir("eval-fake-opencode-")
    const { signals } = fakeServer(bin, 2)
    const port = await freePort()

    await startAndStop(bin, port, 15_000)

    expect(await isListening("127.0.0.1", port)).toBe(false)
    expect(Number(readFileSync(signals, "utf-8"))).toBe(2)
  }, 30_000)

  test("returns at the timeout and logs when the server never exits", async () => {
    const bin = tempDir("eval-fake-opencode-")
    const { pid } = fakeServer(bin, 0)
    const port = await freePort()

    try {
      const logs = await startAndStop(bin, port, 1_500)
      expect(logs.at(-1)).toBe(`OpenCode server at http://127.0.0.1:${port} still running 1.5s after stop`)
      expect(await isListening("127.0.0.1", port)).toBe(true)
    } finally {
      process.kill(Number(readFileSync(pid, "utf-8")), "SIGKILL")
    }
  }, 30_000)
})

describe("OpencodeDriver.runCommand", () => {
  /** A client double: scripted SSE events, recorded question replies. */
  function fakeClient(events: unknown[]) {
    const replies: Array<{ requestID: string; answers: string[][] }> = []
    const client = {
      event: {
        subscribe: async () => ({
          stream: (async function* () {
            for (const e of events) yield e
          })(),
        }),
      },
      session: { command: () => Promise.resolve({}) },
      question: {
        reply: async (r: { requestID: string; answers: string[][] }) => {
          replies.push(r)
        },
        reject: async () => {},
      },
    }
    return { client, replies }
  }

  function childQuestion(sessionID: string) {
    return {
      type: "question.asked",
      properties: {
        id: "q-child",
        sessionID,
        questions: [{ header: "Commit approval", question: "Approve this commit message?", options: [{ label: "Approve and commit" }] }],
      },
    }
  }

  test("answers a delegated child's question with the scripted answers", async () => {
    const { client, replies } = fakeClient([
      { type: "session.status", properties: { sessionID: "root", status: { type: "busy" } } },
      childQuestion("child"),
      { type: "session.status", properties: { sessionID: "root", status: { type: "idle" } } },
    ])
    const driver = new OpencodeDriver({ projectDir: tempDir("eval-driver-q-") })
    ;(driver as unknown as { client: unknown }).client = client

    const result = await driver.runCommand("root", "finale-eval", "", { vars: {} })

    expect(result.success).toBe(true)
    expect(replies).toEqual([{ requestID: "q-child", answers: [["Approve"]] }])
  })

  test("answers from the fixture patterns it was given", async () => {
    const { client, replies } = fakeClient([
      { type: "session.status", properties: { sessionID: "root", status: { type: "busy" } } },
      childQuestion("child"),
      { type: "session.status", properties: { sessionID: "root", status: { type: "idle" } } },
    ])
    const answerPatterns = [
      { match: /commit/i, answer: () => ({ action: "reply" as const, labels: [["Approve and commit"]] }) },
    ]
    const driver = new OpencodeDriver({ projectDir: tempDir("eval-driver-q-"), answerPatterns })
    ;(driver as unknown as { client: unknown }).client = client

    const result = await driver.runCommand("root", "finale-eval", "", { vars: {} })

    expect(result.success).toBe(true)
    expect(replies).toEqual([{ requestID: "q-child", answers: [["Approve and commit"]] }])
  })

  test("leaves a child's question to the plugin in plugin mode", async () => {
    const { client, replies } = fakeClient([
      { type: "session.status", properties: { sessionID: "root", status: { type: "busy" } } },
      childQuestion("child"),
      { type: "session.status", properties: { sessionID: "root", status: { type: "idle" } } },
    ])
    const driver = new OpencodeDriver({ projectDir: tempDir("eval-driver-q-"), answerer: "plugin" })
    ;(driver as unknown as { client: unknown }).client = client

    const result = await driver.runCommand("root", "finale-eval", "", { vars: {} })

    expect(result.success).toBe(true)
    expect(replies).toEqual([])
  })
})
