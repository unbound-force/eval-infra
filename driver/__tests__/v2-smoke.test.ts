/**
 * Gated smoke test for a real v2 server.
 *
 * Skips unless `opencode --version` on PATH reports 2.x — a missing
 * binary, or a v1 one, means this never runs (CI installs a pinned
 * 2.6.6 for it; see the V2 Smoke job in ci.yml). With a 2.x binary it
 * drives a real server through the driver's own lifecycle — start,
 * sign in (the v2 password → Basic-auth handshake), create a session,
 * stop — with no model call, asserting the port is freed.
 */
import { describe, expect, test } from "bun:test"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { isListening, OpencodeDriver, probeRunner } from "../opencode-driver.ts"
import { detectOpencodeVersion } from "../opencode-version.ts"

/** The binary on PATH, or null when it is missing or its version unmapped. */
const binary = (() => {
  try {
    return detectOpencodeVersion(probeRunner, process.cwd())
  } catch {
    return null
  }
})()

/** A free TCP port on 127.0.0.1. */
async function freePort(): Promise<number> {
  const server = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data() {} } })
  const port = server.port
  server.stop(true)
  return port
}

describe("v2 smoke", () => {
  test.if(binary?.major === 2)(
    "starts, signs in, creates a session, and stops a real v2 server",
    async () => {
      const project = mkdtempSync(join(tmpdir(), "eval-v2-smoke-"))
      const port = await freePort()
      try {
        const driver = new OpencodeDriver({
          projectDir: project,
          port,
          timeout: 30_000,
          stopTimeout: 15_000,
        })

        // start() spawns the binary, gates on its readiness line,
        // captures the one-time password, and health-checks through
        // the authenticated transport — the v2 sign-in.
        await driver.start()

        const sessionID = await driver.createSession("v2 smoke")
        expect(sessionID).toMatch(/^ses_/)

        await driver.stop()
        expect(await isListening("127.0.0.1", port)).toBe(false)
      } finally {
        rmSync(project, { recursive: true, force: true })
      }
    },
    90_000,
  )
})
