/**
 * Unit tests for opencode-driver.ts.
 *
 * Tests cover:
 * - start() launching `opencode serve` in the project directory, so a
 *   command template's !`cmd` runs against the project, not the
 *   directory the driver was started from
 * - stop() re-signalling a server that missed the first SIGTERM, so its
 *   port is free for the next fixture
 * - the v2 server lifecycle: spawn, readiness gate, loopback-only
 *   enforcement, redacted startup errors, and the SIGKILL escalation
 *   at stop()'s deadline
 */

import { afterEach, describe, expect, test } from "bun:test"
import { chmodSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"
import type { AnswerPattern } from "../answers.ts"
import { isListening, OpencodeDriver, sleep } from "../opencode-driver.ts"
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
      `#!/usr/bin/env bash\ncase "$1" in --version) echo "1.18.11"; exit 0;; esac\npwd > "${record}"\necho "opencode server listening on http://127.0.0.1:9"\nexec sleep 30\n`,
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
if (process.argv.includes("--version")) { console.log("1.18.11"); process.exit(0) }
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

// ── v2 server lifecycle ──────────────────────────────────────

/** The fake v2 server's stdout password; a shape the real 2.6.6 uses. */
const V2_FAKE_PASSWORD = "v2-secret-token-" + "x".repeat(28)

/**
 * Write a fake opencode reporting version 2.6.6 and running `body` on
 * serve; the driver's spawn arguments arrive in process.argv.
 */
function writeV2Binary(bin: string, body: string): void {
  writeFileSync(
    join(bin, "opencode"),
    `#!/usr/bin/env bun
if (process.argv.includes("--version")) { console.log("2.6.6"); process.exit(0) }
const port = Number(process.argv[process.argv.indexOf("--port") + 1])
${body}
`,
  )
  chmodSync(join(bin, "opencode"), 0o755)
}

/**
 * Start a driver against a fake v2 binary, capturing its log lines.
 * The fake's API is minimal (health-shaped JSON on every route), so
 * start() runs through the v2 transport's health and config calls;
 * command-level behavior is the 3.x tests' business.
 */
async function driveV2(
  bin: string,
  port: number,
  opts: {
    timeout?: number
    stopTimeout?: number
    answerer?: "scripted" | "plugin"
    answerPatterns?: AnswerPattern[]
    questionTimeoutMs?: number
  } = {},
): Promise<{ driver: OpencodeDriver; logs: string[] }> {
  const logs: string[] = []
  const driver = new OpencodeDriver({
    projectDir: tempDir("eval-project-"),
    port,
    timeout: opts.timeout ?? 10_000,
    stopTimeout: opts.stopTimeout,
    answerer: opts.answerer,
    answerPatterns: opts.answerPatterns,
    questionTimeoutMs: opts.questionTimeoutMs,
  })
  ;(driver as unknown as { logFn: (m: string) => void }).logFn = (m) => logs.push(m)
  await withEnv({ PATH: `${bin}${delimiter}${process.env.PATH}` }, async () => {
    await driver.start().catch(() => {})
  })
  return { driver, logs }
}

/** Wait until nothing accepts connections on the port (bounded). */
async function untilFree(port: number, tries = 40): Promise<boolean> {
  for (let i = 0; i < tries; i++) {
    if (!(await isListening("127.0.0.1", port))) return true
    await sleep(50)
  }
  return false
}

describe("OpencodeDriver v2 lifecycle", () => {
  test("starts a v2 binary through the v2 lifecycle and stops cleanly", async () => {
    const bin = tempDir("eval-fake-v2-")
    writeV2Binary(
      bin,
      `
console.log("server listening on http://127.0.0.1:" + port)
console.log("server password " + ${JSON.stringify(V2_FAKE_PASSWORD)})
Bun.serve({ hostname: "127.0.0.1", port, fetch: () => Response.json({ healthy: true }) })
process.on("SIGTERM", () => process.exit(0))
`,
    )
    const port = await freePort()

    const { driver, logs } = await driveV2(bin, port)

    // The probe routed the start through the v2 lifecycle and the v2
    // transport: health and config came back over the checked fetch.
    expect(logs).toContain("OpenCode 2.6.6 — v2 protocol")
    expect(logs).toContain(`Server listening at http://127.0.0.1:${port}`)
    expect(logs).toContain("Server healthy")
    expect(logs).toContain("Plugins: none")
    expect(await isListening("127.0.0.1", port)).toBe(true)
    // The password the fake printed never reaches a log line.
    expect(logs.some((l) => l.includes(V2_FAKE_PASSWORD))).toBe(false)

    await driver.stop()
    expect(await isListening("127.0.0.1", port)).toBe(false)
  }, 30_000)

  test("refuses a server that announces a non-loopback address", async () => {
    const bin = tempDir("eval-fake-v2-")
    writeV2Binary(
      bin,
      `
console.log("server listening on http://0.0.0.0:" + port)
console.log("server password " + ${JSON.stringify(V2_FAKE_PASSWORD)})
Bun.serve({ hostname: "127.0.0.1", port, fetch: () => new Response("ok") })
process.on("SIGTERM", () => process.exit(0))
`,
    )
    const port = await freePort()

    const logs: string[] = []
    const driver = new OpencodeDriver({ projectDir: tempDir("eval-project-"), port, timeout: 10_000 })
    ;(driver as unknown as { logFn: (m: string) => void }).logFn = (m) => logs.push(m)
    await withEnv({ PATH: `${bin}${delimiter}${process.env.PATH}` }, async () => {
      await expect(driver.start()).rejects.toThrow(/non-loopback address.*refusing to continue/s)
    })

    // The refusing start killed the server: its port went with it.
    expect(await untilFree(port)).toBe(true)
  }, 30_000)

  test("carries redacted output into the exit error", async () => {
    const bin = tempDir("eval-fake-v2-")
    // Password prints, but no listening line ever does: the exit below
    // fires before readiness, so the error must show what happened —
    // with the password stripped.
    writeV2Binary(
      bin,
      `
console.log("server password " + ${JSON.stringify(V2_FAKE_PASSWORD)})
console.error("FATAL: cannot load config")
process.exit(3)
`,
    )
    const port = await freePort()

    const driver = new OpencodeDriver({ projectDir: tempDir("eval-project-"), port, timeout: 10_000 })
    const err = await withEnv({ PATH: `${bin}${delimiter}${process.env.PATH}` }, async () =>
      driver.start().catch((e: Error) => e),
    )

    expect(err).toBeInstanceOf(Error)
    expect((err as Error).message).toContain("exited before listening (code 3)")
    expect((err as Error).message).toContain("FATAL: cannot load config")
    expect((err as Error).message).toContain("server password <redacted>")
    expect((err as Error).message).not.toContain(V2_FAKE_PASSWORD)
  }, 30_000)

  test("redacts every occurrence of the password, across streams and chunk splits", async () => {
    const bin = tempDir("eval-fake-v2-")
    // The same token returns whole, split across two writes, on
    // stderr, and embedded in a longer word — every occurrence must
    // go, whichever stream carried it and wherever the chunk boundary
    // fell (DRV-FR-002's value-scope redaction).
    const half = Math.floor(V2_FAKE_PASSWORD.length / 2)
    writeV2Binary(
      bin,
      `
console.log("server password " + ${JSON.stringify(V2_FAKE_PASSWORD)})
console.log("again: " + ${JSON.stringify(V2_FAKE_PASSWORD)})
process.stdout.write("split: " + ${JSON.stringify(V2_FAKE_PASSWORD.slice(0, half))})
process.stdout.write(${JSON.stringify(V2_FAKE_PASSWORD.slice(half))} + "\\n")
console.error("stderr copy: " + ${JSON.stringify(V2_FAKE_PASSWORD)})
console.log("embedded: x" + ${JSON.stringify(V2_FAKE_PASSWORD)} + "x")
process.exit(3)
`,
    )
    const port = await freePort()

    const driver = new OpencodeDriver({ projectDir: tempDir("eval-project-"), port, timeout: 10_000 })
    const err = await withEnv({ PATH: `${bin}${delimiter}${process.env.PATH}` }, async () =>
      driver.start().catch((e: Error) => e),
    )

    expect(err).toBeInstanceOf(Error)
    const msg = (err as Error).message
    expect(msg).not.toContain(V2_FAKE_PASSWORD)
    expect(msg).toContain("again: <redacted>")
    expect(msg).toContain("split: <redacted>")
    expect(msg).toContain("stderr copy: <redacted>")
    expect(msg).toContain("embedded: x<redacted>x")
  }, 30_000)

  test("bounds captured output to the last 64 KiB and names the dropped byte count", async () => {
    const bin = tempDir("eval-fake-v2-")
    const passwordLine = `server password ${V2_FAKE_PASSWORD}\n`
    const head = `HEAD-SENTINEL${"a".repeat(20_000)}\n`
    const bulk = `${"b".repeat(64 * 1024)}\n`
    const tail = `TAIL-SENTINEL${"c".repeat(100)}\n`
    const dropped = passwordLine.length + head.length + bulk.length + tail.length - 64 * 1024
    writeV2Binary(
      bin,
      `
console.log("server password " + ${JSON.stringify(V2_FAKE_PASSWORD)})
process.stdout.write(${JSON.stringify(head)})
process.stdout.write(${JSON.stringify(bulk)})
process.stdout.write(${JSON.stringify(tail)})
process.exit(3)
`,
    )
    const port = await freePort()

    const driver = new OpencodeDriver({ projectDir: tempDir("eval-project-"), port, timeout: 10_000 })
    const err = await withEnv({ PATH: `${bin}${delimiter}${process.env.PATH}` }, async () =>
      driver.start().catch((e: Error) => e),
    )

    expect(err).toBeInstanceOf(Error)
    const msg = (err as Error).message
    // The live buffer kept only the last 64 KiB: the marker names the
    // dropped count (DRV-FR-009), the tail survives, the head does
    // not, and the message stays bounded.
    expect(msg).toContain(`output truncated, ${dropped} bytes dropped, last 64 KiB shown`)
    expect(msg).toContain("TAIL-SENTINEL")
    expect(msg).not.toContain("HEAD-SENTINEL")
    expect(msg.length).toBeLessThan(70_000)
  }, 30_000)

  test("refuses a server that announces a port other than the one requested", async () => {
    const bin = tempDir("eval-fake-v2-")
    writeV2Binary(
      bin,
      `
console.log("server listening on http://127.0.0.1:" + (port + 1))
console.log("server password " + ${JSON.stringify(V2_FAKE_PASSWORD)})
Bun.serve({ hostname: "127.0.0.1", port, fetch: () => new Response("ok") })
process.on("SIGTERM", () => process.exit(0))
`,
    )
    const port = await freePort()

    const driver = new OpencodeDriver({ projectDir: tempDir("eval-project-"), port, timeout: 10_000 })
    await withEnv({ PATH: `${bin}${delimiter}${process.env.PATH}` }, async () => {
      await expect(driver.start()).rejects.toThrow(/listening on port \d+, expected \d+/)
    })

    // The refusing start killed the server: its port went with it.
    expect(await untilFree(port)).toBe(true)
  }, 30_000)

  test("refuses a server that announces an unparseable address", async () => {
    const bin = tempDir("eval-fake-v2-")
    writeV2Binary(
      bin,
      `
console.log("server listening on not a url at all")
console.log("server password " + ${JSON.stringify(V2_FAKE_PASSWORD)})
Bun.serve({ hostname: "127.0.0.1", port, fetch: () => new Response("ok") })
process.on("SIGTERM", () => process.exit(0))
`,
    )
    const port = await freePort()

    const driver = new OpencodeDriver({ projectDir: tempDir("eval-project-"), port, timeout: 10_000 })
    await withEnv({ PATH: `${bin}${delimiter}${process.env.PATH}` }, async () => {
      await expect(driver.start()).rejects.toThrow(/unparseable address.*refusing to continue/s)
    })

    // The malformed announce failed the gate — bounded and redacted,
    // with the server it spawned gone rather than orphaned on its port.
    expect(await untilFree(port)).toBe(true)
  }, 30_000)

  test("refuses a server that announces [::] (wildcard is not loopback)", async () => {
    const bin = tempDir("eval-fake-v2-")
    writeV2Binary(
      bin,
      `
console.log("server listening on http://[::]:" + port)
console.log("server password " + ${JSON.stringify(V2_FAKE_PASSWORD)})
Bun.serve({ hostname: "127.0.0.1", port, fetch: () => new Response("ok") })
process.on("SIGTERM", () => process.exit(0))
`,
    )
    const port = await freePort()

    const driver = new OpencodeDriver({ projectDir: tempDir("eval-project-"), port, timeout: 10_000 })
    await withEnv({ PATH: `${bin}${delimiter}${process.env.PATH}` }, async () => {
      await expect(driver.start()).rejects.toThrow(/non-loopback address.*refusing to continue/s)
    })
    expect(await untilFree(port)).toBe(true)
  }, 30_000)

  test("accepts a server that announces localhost (loopback by name)", async () => {
    const bin = tempDir("eval-fake-v2-")
    writeV2Binary(
      bin,
      `
console.log("server listening on http://localhost:" + port)
console.log("server password " + ${JSON.stringify(V2_FAKE_PASSWORD)})
Bun.serve({ hostname: "127.0.0.1", port, fetch: () => Response.json({ healthy: true }) })
process.on("SIGTERM", () => process.exit(0))
`,
    )
    const port = await freePort()

    const { driver, logs } = await driveV2(bin, port)

    expect(logs).toContain(`Server listening at http://localhost:${port}`)
    expect(logs).toContain("Server healthy")
    expect(await isListening("127.0.0.1", port)).toBe(true)

    await driver.stop()
    expect(await isListening("127.0.0.1", port)).toBe(false)
  }, 30_000)

  test("accepts a server that announces [::1] (bracketed IPv6 loopback)", async () => {
    const bin = tempDir("eval-fake-v2-")
    writeV2Binary(
      bin,
      `
console.log("server listening on http://[::1]:" + port)
console.log("server password " + ${JSON.stringify(V2_FAKE_PASSWORD)})
Bun.serve({ hostname: "::1", port, fetch: () => Response.json({ healthy: true }) })
process.on("SIGTERM", () => process.exit(0))
`,
    )
    const port = await freePort()

    const { driver, logs } = await driveV2(bin, port)

    expect(logs).toContain(`Server listening at http://[::1]:${port}`)
    expect(logs).toContain("Server healthy")
    expect(await isListening("::1", port)).toBe(true)

    await driver.stop()
    expect(await isListening("::1", port)).toBe(false)
  }, 30_000)

  test("times out a server that never becomes ready", async () => {
    const bin = tempDir("eval-fake-v2-")
    writeV2Binary(
      bin,
      `
console.log("warming up")
setInterval(() => {}, 1_000)
`,
    )
    const port = await freePort()

    const driver = new OpencodeDriver({ projectDir: tempDir("eval-project-"), port, timeout: 800 })
    const err = await withEnv({ PATH: `${bin}${delimiter}${process.env.PATH}` }, async () =>
      driver.start().catch((e: Error) => e),
    )

    expect(err).toBeInstanceOf(Error)
    expect((err as Error).message).toContain("did not become ready within 0.8s")
    expect((err as Error).message).toContain("warming up")
    expect(await untilFree(port)).toBe(true)
  }, 30_000)

  test("SIGKILLs a server that ignores every SIGTERM at the stop deadline", async () => {
    const bin = tempDir("eval-fake-v2-")
    const pidFile = join(bin, "pid")
    const signals = join(bin, "signals")
    writeV2Binary(
      bin,
      `
console.log("server listening on http://127.0.0.1:" + port)
console.log("server password " + ${JSON.stringify(V2_FAKE_PASSWORD)})
Bun.serve({ hostname: "127.0.0.1", port, fetch: () => new Response("ok") })
require("node:fs").writeFileSync(${JSON.stringify(pidFile)}, String(process.pid))
let count = 0
process.on("SIGTERM", () => {
  count++
  require("node:fs").writeFileSync(${JSON.stringify(signals)}, String(count))
})
`,
    )
    const port = await freePort()

    try {
      const { driver, logs } = await driveV2(bin, port, { stopTimeout: 1_200 })
      expect(await isListening("127.0.0.1", port)).toBe(true)

      await driver.stop()

      // One SIGTERM (the initial close), then the deadline escalation.
      expect(readFileSync(signals, "utf-8")).toBe("1")
      expect(logs.at(-1)).toBe(`OpenCode server at http://127.0.0.1:${port} still running 1.2s after stop`)
      expect(await untilFree(port)).toBe(true)
    } finally {
      // Cleanup only if the escalation somehow failed.
      try {
        process.kill(Number(readFileSync(pidFile, "utf-8")), "SIGKILL")
      } catch {}
    }
  }, 30_000)
})

// ── v2 command execution ─────────────────────────────────────

describe("OpencodeDriver v2 commands", () => {
  test("completes a command from the recorded v2 execution events", async () => {
    const bin = tempDir("eval-fake-v2-")
    const createBodyFile = join(bin, "create-body.json")
    const commandBodyFile = join(bin, "command-body.json")
    writeV2Binary(
      bin,
      `
const fs = require("node:fs")
console.log("server listening on http://127.0.0.1:" + port)
console.log("server password " + ${JSON.stringify(V2_FAKE_PASSWORD)})
const senders = []
Bun.serve({
  hostname: "127.0.0.1", port,
  fetch: async (req) => {
    const path = new URL(req.url).pathname
    if (path === "/api/event") {
      const enc = new TextEncoder()
      const stream = new ReadableStream({
        start(controller) {
          const send = (obj) => controller.enqueue(enc.encode("data: " + JSON.stringify(obj) + "\\n\\n"))
          // The real server opens the connection with server.connected.
          send({ type: "server.connected", data: {} })
          senders.push(send)
        },
      })
      return new Response(stream, { headers: { "content-type": "text/event-stream" } })
    }
    if (path === "/api/session" && req.method === "POST") {
      fs.writeFileSync(${JSON.stringify(createBodyFile)}, await req.text())
      return Response.json({ data: { id: "ses_v2fake" } })
    }
    if (path === "/api/session/ses_v2fake/command" && req.method === "POST") {
      fs.writeFileSync(${JSON.stringify(commandBodyFile)}, await req.text())
      // Model the real server's processing latency: execution starts,
      // then completes, a moment after the command is accepted.
      setTimeout(() => {
        for (const send of senders) {
          send({ type: "session.execution.started", data: { sessionID: "ses_v2fake" } })
          send({ type: "session.execution.succeeded", data: { sessionID: "ses_v2fake" } })
        }
      }, 50)
      return new Response(null, { status: 204 })
    }
    if (path === "/api/info") return Response.json({ version: "2.6.6" })
    if (path === "/api/config") return Response.json([])
    return Response.json({})
  },
})
process.on("SIGTERM", () => process.exit(0))
`,
    )
    const port = await freePort()

    const { driver, logs } = await driveV2(bin, port)
    try {
      const sessionID = await driver.createSession("v2 scripted run")
      expect(sessionID).toBe("ses_v2fake")

      const result = await driver.runCommand(sessionID, "finale-eval", "", { vars: {} }, 20_000)
      expect(result.success).toBe(true)

      // The busy-then-idle rule fired on the mapped execution events.
      expect(logs).toContain("Session busy — processing")
      expect(logs).toContain("Session idle — command complete")

      // The v2 wire shapes reached the server: the scripted driver
      // pre-grants permissions at create, and the command carries
      // its name.
      const create = JSON.parse(readFileSync(createBodyFile, "utf-8")) as {
        permissions?: Array<{ action?: string; resource?: string; effect?: string }>
      }
      const rules = create.permissions ?? []
      expect(rules.length).toBeGreaterThan(0)
      expect(rules.every((r) => r.effect === "allow")).toBe(true)
      expect(rules.some((r) => r.resource === "*")).toBe(true)

      const command = JSON.parse(readFileSync(commandBodyFile, "utf-8")) as { name?: string }
      expect(command.name).toBe("finale-eval")
    } finally {
      await driver.stop()
    }
    expect(await untilFree(port)).toBe(true)
  }, 30_000)
})

// ── v2 question flows ────────────────────────────────────────

/** The recorded form field shape (fixtures/v2/form-detail.json). */
const V2_FORM_FIELDS = [
  {
    key: "q0",
    title: "Color",
    description: "Which color do you prefer?",
    type: "string",
    options: [
      { value: "red", label: "red", description: "Red" },
      { value: "blue", label: "blue", description: "Blue" },
    ],
    custom: true,
  },
]

/** The form id the scenarios serve. */
const V2_FORM_ID = "frm_test"

/** One logged fake-server request: which route, with what payload. */
type V2Request = { name: string; body: Record<string, unknown> }

/** The fake's request log, one JSON entry per line. */
function readV2Requests(bin: string): V2Request[] {
  const file = join(bin, "requests.jsonl")
  if (!existsSync(file)) return []
  return readFileSync(file, "utf-8")
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as V2Request)
}

/**
 * Drive one question scenario against a fake v2 server. The command
 * triggers a form.created carrying the recorded field shape; form
 * replies and cancels are logged with their session and form ids,
 * and the fake emits the follow-up events the real server would —
 * form.replied on answer, form.cancelled on cancel, and the
 * execution completion the answered flows end on.
 */
async function driveV2Questions(
  scenario: {
    mode: "answered" | "bail" | "child" | "timeout" | "approve" | "reject"
    triggerDelayMs?: number
  },
  driverOpts: {
    answerer?: "scripted" | "plugin"
    answerPatterns?: AnswerPattern[]
    questionTimeoutMs?: number
  } = {},
): Promise<{
  driver: OpencodeDriver
  logs: string[]
  requests: () => V2Request[]
  port: number
}> {
  const bin = tempDir("eval-fake-v2-")
  writeFileSync(
    join(bin, "scenario.json"),
    JSON.stringify({
      mode: scenario.mode,
      triggerDelayMs: scenario.triggerDelayMs ?? 600,
      formID: V2_FORM_ID,
      childSessionID: "ses_child",
      permissionID: "per_test",
      fields: V2_FORM_FIELDS,
    }),
  )
  writeV2Binary(
    bin,
    `
const fs = require("node:fs")
const scenario = JSON.parse(fs.readFileSync(${JSON.stringify(join(bin, "scenario.json"))}, "utf-8"))
console.log("server listening on http://127.0.0.1:" + port)
console.log("server password " + ${JSON.stringify(V2_FAKE_PASSWORD)})
const senders = []
const send = (obj) => { for (const s of senders) { try { s(obj) } catch {} } }
const log = (name, body) => fs.appendFileSync(${JSON.stringify(join(bin, "requests.jsonl"))}, JSON.stringify({ name, body }) + "\\n")
Bun.serve({
  hostname: "127.0.0.1", port,
  fetch: async (req) => {
    const path = new URL(req.url).pathname
    if (path === "/api/event") {
      const enc = new TextEncoder()
      const stream = new ReadableStream({
        start(controller) {
          const sendOne = (obj) => controller.enqueue(enc.encode("data: " + JSON.stringify(obj) + "\\n\\n"))
          sendOne({ type: "server.connected", data: {} })
          senders.push(sendOne)
        },
      })
      return new Response(stream, { headers: { "content-type": "text/event-stream" } })
    }
    if (path === "/api/info") return Response.json({ version: "2.6.6" })
    if (path === "/api/config") return Response.json([])
    if (path === "/api/session" && req.method === "POST") return Response.json({ data: { id: "ses_v2fake" } })
    const reply = path.match(/^\\/api\\/session\\/([^/]+)\\/form\\/([^/]+)\\/reply$/)
    if (reply && req.method === "POST") {
      log("reply", { sessionID: reply[1], formID: reply[2], body: JSON.parse(await req.text()) })
      if (scenario.mode === "answered" || scenario.mode === "child") {
        send({ type: "form.replied", data: { id: reply[2], sessionID: reply[1], answer: {} } })
        if (reply[1] === "ses_v2fake") send({ type: "session.execution.succeeded", data: { sessionID: "ses_v2fake" } })
      }
      return new Response(null, { status: 204 })
    }
    const form = path.match(/^\\/api\\/session\\/([^/]+)\\/form\\/([^/]+)$/)
    if (form) {
      if (req.method === "GET") {
        return Response.json({ data: { id: form[2], sessionID: form[1], title: "Questions", metadata: {}, fields: scenario.fields, state: { status: "pending" } } })
      }
      // form.cancel is a DELETE of the form itself, per the 2.6.6 client.
      if (req.method === "DELETE") {
        log("cancel", { sessionID: form[1], formID: form[2] })
        if (scenario.mode === "bail") send({ type: "form.cancelled", data: { id: form[2], sessionID: form[1] } })
        return new Response(null, { status: 204 })
      }
    }
    const permission = path.match(/^\\/api\\/session\\/([^/]+)\\/permission\\/([^/]+)\\/reply$/)
    if (permission && req.method === "POST") {
      log("permission", { sessionID: permission[1], requestID: permission[2], body: JSON.parse(await req.text()) })
      send({ type: "session.execution.succeeded", data: { sessionID: "ses_v2fake" } })
      return new Response(null, { status: 204 })
    }
    if (path === "/api/session/ses_v2fake/command" && req.method === "POST") {
      await req.text()
      const sid = scenario.mode === "child" ? scenario.childSessionID : "ses_v2fake"
      // The real server starts processing a moment after accepting the
      // command — by then the SSE subscriber is attached. Emitting in
      // the same tick as the POST would race the event connection and
      // drop the event before any controller exists.
      setTimeout(() => {
        send({ type: "session.execution.started", data: { sessionID: "ses_v2fake" } })
        if (scenario.mode === "approve" || scenario.mode === "reject") {
          // The recorded permission.asked shape: action and resources.
          send({
            type: "permission.asked",
            data: {
              id: scenario.permissionID,
              sessionID: "ses_v2fake",
              action: "shell",
              resources: ["echo permission-test-marker"],
              save: ["echo *"],
              source: { type: "tool", messageID: "msg_1", id: "call_1" },
            },
          })
        } else {
          send({
            type: "form.created",
            data: { form: { id: scenario.formID, sessionID: sid, title: "Questions", metadata: {}, fields: scenario.fields, state: { status: "pending" } } },
          })
        }
      }, 50)
      if (scenario.mode === "child") setTimeout(() => send({ type: "session.execution.succeeded", data: { sessionID: "ses_v2fake" } }), 700)
      if (scenario.mode === "timeout") setTimeout(() => send({ type: "session.text.delta", data: { sessionID: "ses_v2fake" } }), scenario.triggerDelayMs)
      return new Response(null, { status: 204 })
    }
    return Response.json({})
  },
})
process.on("SIGTERM", () => process.exit(0))
`,
  )
  const port = await freePort()
  const { driver, logs } = await driveV2(bin, port, driverOpts)
  return { driver, logs, requests: () => readV2Requests(bin), port }
}

describe("OpencodeDriver v2 questions", () => {
  const colorAnswer: AnswerPattern[] = [
    { match: /color/i, answer: () => ({ action: "reply" as const, labels: [["red"]] }) },
  ]
  const colorBail: AnswerPattern[] = [
    { match: /color/i, answer: () => ({ action: "bail" as const, reason: "colors need a human" }) },
  ]

  test("answers a form through the reply route with option values", async () => {
    const { driver, requests } = await driveV2Questions({ mode: "answered" }, { answerPatterns: colorAnswer })
    try {
      const sessionID = await driver.createSession("v2 answered")
      const result = await driver.runCommand(sessionID, "finale-eval", "", { vars: {} }, 20_000)
      expect(result.success).toBe(true)
    } finally {
      await driver.stop()
    }

    // The scripted label reached the reply route keyed by field key
    // with the option VALUE — the wire shape the recorded server took.
    expect(requests()).toContainEqual({
      name: "reply",
      body: { sessionID: "ses_v2fake", formID: V2_FORM_ID, body: { answer: { q0: "red" } } },
    })
    expect(requests().filter((r) => r.name === "cancel")).toEqual([])
  }, 30_000)

  test("bails through the cancel route when the answer script says so", async () => {
    const { driver, logs, requests } = await driveV2Questions({ mode: "bail" }, { answerPatterns: colorBail })
    try {
      const sessionID = await driver.createSession("v2 bail")
      const result = await driver.runCommand(sessionID, "finale-eval", "", { vars: {} }, 20_000)
      expect(result.success).toBe(false)
      expect(result.reason).toBe("colors need a human")
    } finally {
      await driver.stop()
    }

    expect(logs).toContain("Bailing: colors need a human")
    // The bail rejected the form: a DELETE of the form itself.
    expect(requests()).toContainEqual({
      name: "cancel",
      body: { sessionID: "ses_v2fake", formID: V2_FORM_ID },
    })
    expect(requests().filter((r) => r.name === "reply")).toEqual([])
  }, 30_000)

  test("answers a delegated child session's form through its own session route", async () => {
    const { driver, requests } = await driveV2Questions({ mode: "child" }, { answerPatterns: colorAnswer })
    try {
      const sessionID = await driver.createSession("v2 child")
      const result = await driver.runCommand(sessionID, "finale-eval", "", { vars: {} }, 20_000)
      expect(result.success).toBe(true)
    } finally {
      await driver.stop()
    }

    // The reply went to the child session's form route — v2 replies
    // are session-scoped, and the child's question is not the
    // command's own.
    expect(requests()).toContainEqual({
      name: "reply",
      body: { sessionID: "ses_child", formID: V2_FORM_ID, body: { answer: { q0: "red" } } },
    })
  }, 30_000)

  test("records and times out an unanswered form in plugin mode", async () => {
    const { driver, requests } = await driveV2Questions(
      { mode: "timeout", triggerDelayMs: 500 },
      { answerer: "plugin", questionTimeoutMs: 300 },
    )
    try {
      const sessionID = await driver.createSession("v2 timeout")
      const result = await driver.runCommand(sessionID, "finale-eval", "", { vars: {} }, 20_000)
      expect(result.success).toBe(false)
      expect(result.reason).toBe("Question unanswered after 0.3s: Color")
    } finally {
      await driver.stop()
    }

    // The plugin never answers, so the questionTimeoutMs sweep
    // cancelled the form.
    expect(requests()).toContainEqual({
      name: "cancel",
      body: { sessionID: "ses_v2fake", formID: V2_FORM_ID },
    })

    // The record carries the AskContext mapped from the recorded
    // form shape: field titles as headers, labels as options.
    expect(driver.interactions.questions).toEqual([
      {
        requestID: V2_FORM_ID,
        sessionID: "ses_v2fake",
        questions: [
          { header: "Color", question: "Which color do you prefer?", options: ["red", "blue"] },
        ],
        status: "unanswered",
        answers: null,
        askedAt: expect.any(Number),
      },
    ])
  }, 30_000)
})

// ── v2 permission flows ──────────────────────────────────────

describe("OpencodeDriver v2 permissions", () => {
  test("auto-approves a permission ask through the v2 reply route in scripted mode", async () => {
    const { driver, logs, requests } = await driveV2Questions({ mode: "approve" })
    try {
      const sessionID = await driver.createSession("v2 approve")
      const result = await driver.runCommand(sessionID, "finale-eval", "", { vars: {} }, 20_000)
      expect(result.success).toBe(true)
    } finally {
      await driver.stop()
    }

    expect(logs).toContain("Permission: auto-approving shell (echo permission-test-marker)")
    expect(requests()).toContainEqual({
      name: "permission",
      body: { sessionID: "ses_v2fake", requestID: "per_test", body: { decision: "once" } },
    })
  }, 30_000)

  test("rejects and records a permission ask in plugin mode", async () => {
    const { driver, logs, requests } = await driveV2Questions({ mode: "reject" }, { answerer: "plugin" })
    try {
      const sessionID = await driver.createSession("v2 reject")
      const result = await driver.runCommand(sessionID, "finale-eval", "", { vars: {} }, 20_000)
      expect(result.success).toBe(true)
    } finally {
      await driver.stop()
    }

    expect(logs).toContain("Permission ask rejected: shell (echo permission-test-marker)")
    expect(requests()).toContainEqual({
      name: "permission",
      body: { sessionID: "ses_v2fake", requestID: "per_test", body: { decision: "reject" } },
    })
    // The record carries the mapped ask: the v2 action as the
    // permission name, resources as patterns.
    expect(driver.interactions.permissionAsks).toEqual([
      { sessionID: "ses_v2fake", permission: "shell", patterns: ["echo permission-test-marker"] },
    ])
  }, 30_000)
})
