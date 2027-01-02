/**
 * Unit tests for judge.ts.
 *
 * Tests cover:
 * - parseRubric() frontmatter, criteria, and error cases
 * - buildJudgePrompt() structure and truncation
 * - the v2 judge flow end to end against a fake 2.6.6 server: the
 *   judge starts its own instance (ephemeral port) through the
 *   version-selected factory, creates its session and prompts through
 *   the v2 transport, reads the reply from the persisted messages,
 *   and stops its server with the port freed (DRV-FR-007).
 */
import { afterEach, describe, expect, test } from "bun:test"
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"
import { buildJudgePrompt, judge, parseRubric } from "../judge.ts"
import { isListening } from "../opencode-driver.ts"
import { withEnv } from "../workdir.ts"

// ── parseRubric tests ────────────────────────────────────────

describe("parseRubric", () => {
  test("parses valid rubric with frontmatter and criteria", () => {
    const content = `---
rubric_version: "1"
pass_threshold: 0.50
weights:
  completeness: 0.50
  correctness: 0.50
---

## completeness
Does the output include helpful information about available commands?

## correctness
Is the information accurate and well-formatted?
`
    const result = parseRubric(content)

    expect(result.config.rubric_version).toBe("1")
    expect(result.config.pass_threshold).toBe(0.50)
    expect(result.config.weights.completeness).toBe(0.50)
    expect(result.config.weights.correctness).toBe(0.50)
    expect(result.criteria.completeness).toContain("helpful information")
    expect(result.criteria.correctness).toContain("accurate")
  })

  test("throws on missing frontmatter", () => {
    const content = `## completeness
Some description
`
    expect(() => parseRubric(content)).toThrow("missing YAML frontmatter")
  })

  test("throws on missing rubric_version", () => {
    const content = `---
pass_threshold: 0.50
weights:
  completeness: 1.0
---

## completeness
Description
`
    expect(() => parseRubric(content)).toThrow("missing rubric_version")
  })

  test("throws on missing weights", () => {
    const content = `---
rubric_version: "1"
pass_threshold: 0.50
---

## completeness
Description
`
    expect(() => parseRubric(content)).toThrow("missing or invalid weights")
  })

  test("handles weights that don't sum to 1.0", () => {
    const content = `---
rubric_version: "1"
pass_threshold: 0.50
weights:
  completeness: 0.30
  correctness: 0.30
  style: 0.30
---

## completeness
Completeness description

## correctness
Correctness description

## style
Style description
`
    // Should parse without error — normalization happens at scoring time
    const result = parseRubric(content)
    expect(result.config.weights.completeness).toBe(0.30)
    expect(result.config.weights.correctness).toBe(0.30)
    expect(result.config.weights.style).toBe(0.30)
    // Sum is 0.90, not 1.0 — this is valid, normalization is done in judge()
  })

  test("handles empty criteria sections", () => {
    const content = `---
rubric_version: "1"
pass_threshold: 0.50
weights:
  completeness: 1.0
---

## completeness
`
    const result = parseRubric(content)
    expect(result.criteria.completeness).toBe("")
  })

  test("parses multiple criteria sections correctly", () => {
    const content = `---
rubric_version: "1"
pass_threshold: 0.70
weights:
  accuracy: 0.40
  completeness: 0.35
  style: 0.25
---

## accuracy
Is the output factually correct?

## completeness
Does the output cover all required aspects?

## style
Is the output well-formatted and readable?
`
    const result = parseRubric(content)
    expect(Object.keys(result.criteria)).toHaveLength(3)
    expect(result.criteria.accuracy).toContain("factually correct")
    expect(result.criteria.completeness).toContain("required aspects")
    expect(result.criteria.style).toContain("well-formatted")
  })
})

// ── buildJudgePrompt tests ───────────────────────────────────

describe("buildJudgePrompt", () => {
  test("includes criteria, transcript, and diff in prompt", () => {
    const criteria = {
      completeness: "Does it cover everything?",
      correctness: "Is it correct?",
    }
    const transcript = "User: help\nAssistant: Here are the commands..."
    const diff = "diff --git a/file.ts b/file.ts\n+new line"

    const prompt = buildJudgePrompt(criteria, transcript, diff)

    expect(prompt).toContain("completeness")
    expect(prompt).toContain("Does it cover everything?")
    expect(prompt).toContain("correctness")
    expect(prompt).toContain("Is it correct?")
    expect(prompt).toContain("Here are the commands")
    expect(prompt).toContain("+new line")
    expect(prompt).toContain("0.0 to 1.0")
    expect(prompt).toContain("JSON")
  })

  test("truncates long transcripts", () => {
    const criteria = { test: "test" }
    const longTranscript = "x".repeat(100_000)
    const prompt = buildJudgePrompt(criteria, longTranscript, "")

    // Should be truncated to 50k chars
    expect(prompt.length).toBeLessThan(100_000)
  })
})

// ── v2 judge flow ────────────────────────────────────────────

const dirs: string[] = []

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** The one-time password the fake server prints (never the real format). */
const V2_FAKE_PASSWORD = "judge-secret-token-" + "x".repeat(28)

/** One logged fake-server request: which route, with what body. */
type JudgeRequest = { name: string; body: Record<string, unknown> }

/** The fake's request log, one JSON entry per line. */
function readRequests(bin: string): JudgeRequest[] {
  const file = join(bin, "requests.jsonl")
  if (!existsSync(file)) return []
  return readFileSync(file, "utf-8")
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as JudgeRequest)
}

/** The ports every fake instance announced, in order. */
function readPorts(bin: string): number[] {
  const file = join(bin, "ports")
  if (!existsSync(file)) return []
  return readFileSync(file, "utf-8")
    .trim()
    .split("\n")
    .filter(Boolean)
    .map(Number)
}

/**
 * Write a fake 2.6.6 opencode whose judge session replies with the
 * texts in `replies` — one per prompt, tracked in a counter file so a
 * retry against a fresh instance picks the next text. Ports are
 * announced in `bin/ports`, request bodies in `bin/requests.jsonl`.
 */
function writeJudgeBinary(bin: string, replies: string[]): void {
  const requestsFile = join(bin, "requests.jsonl")
  const countFile = join(bin, "prompts")
  const portsFile = join(bin, "ports")
  writeFileSync(
    join(bin, "opencode"),
    `#!/usr/bin/env bun
if (process.argv.includes("--version")) { console.log("2.6.6"); process.exit(0) }
const fs = require("node:fs")
const port = Number(process.argv[process.argv.indexOf("--port") + 1])
const replies = ${JSON.stringify(replies)}
const senders = []
const log = (name, body) =>
  fs.appendFileSync(${JSON.stringify(requestsFile)}, JSON.stringify({ name, body }) + "\\n")
const server = Bun.serve({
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
    if (path === "/api/info") return Response.json({ version: "2.6.6" })
    if (path === "/api/session" && req.method === "POST") {
      log("create", JSON.parse(await req.text()))
      return Response.json({ data: { id: "ses_v2judge" } })
    }
    // collectTrajectory's children walk: no child sessions.
    if (path === "/api/session" && req.method === "GET") return Response.json({ data: [] })
    if (path === "/api/session/ses_v2judge/model" && req.method === "POST") {
      log("model", JSON.parse(await req.text()))
      return new Response(null, { status: 204 })
    }
    if (path === "/api/session/ses_v2judge/prompt" && req.method === "POST") {
      log("prompt", JSON.parse(await req.text()))
      const count = Number(fs.existsSync(${JSON.stringify(countFile)}) ? fs.readFileSync(${JSON.stringify(countFile)}, "utf-8") : "0") + 1
      fs.writeFileSync(${JSON.stringify(countFile)}, String(count))
      // Model the real server's processing latency: execution starts,
      // then completes, a moment after the prompt is accepted.
      setTimeout(() => {
        for (const send of senders) {
          send({ type: "session.execution.started", data: { sessionID: "ses_v2judge" } })
          send({ type: "session.execution.succeeded", data: { sessionID: "ses_v2judge" } })
        }
      }, 50)
      return Response.json({ data: { id: "msg_prompt" } })
    }
    if (path === "/api/session/ses_v2judge/message" && req.method === "GET") {
      const count = Number(fs.readFileSync(${JSON.stringify(countFile)}, "utf-8"))
      const text = replies[Math.min(count - 1, replies.length - 1)]
      return Response.json({ data: [
        { id: "msg_u", type: "user", time: { created: 1 }, content: [{ type: "text", text: "judge prompt" }] },
        { id: "msg_a", type: "assistant",
          time: { created: 2, firstToken: 3, streamed: true, completed: 4 },
          agent: "build", model: { id: "judge-model-fake", providerID: "opencode", variant: "default" },
          content: [{ type: "text", text }], finish: "stop", cost: 0.001,
          tokens: { input: 10, output: 5, reasoning: 0, cache: { read: 0, write: 0 } } },
      ] })
    }
    return Response.json({})
  },
})
fs.appendFileSync(${JSON.stringify(portsFile)}, String(server.port) + "\\n")
console.log("server listening on http://127.0.0.1:" + server.port)
console.log("server password " + ${JSON.stringify(V2_FAKE_PASSWORD)})
process.on("SIGTERM", () => process.exit(0))
`,
  )
  chmodSync(join(bin, "opencode"), 0o755)
}

/** A two-criterion rubric with unequal weights. */
function writeRubric(dir: string): string {
  const path = join(dir, "rubric.md")
  writeFileSync(
    path,
    `---
rubric_version: "1"
pass_threshold: 0.50
weights:
  completeness: 0.60
  correctness: 0.40
---

## completeness
Everything the task asked for is present.

## correctness
What is there works.
`,
  )
  return path
}

const VERDICT = JSON.stringify({
  scores: { completeness: 0.9, correctness: 0.8 },
  reasoning: "Solid work",
})

describe("judge on v2", () => {
  test("judges a fixture against a fake v2 server", async () => {
    const bin = tempDir("eval-fake-v2-judge-")
    writeJudgeBinary(bin, [VERDICT])
    const rubric = writeRubric(tempDir("eval-judge-"))

    const result = await withEnv({ PATH: `${bin}${delimiter}${process.env.PATH}` }, () =>
      judge({
        rubricPath: rubric,
        transcript: "the agent shipped the feature",
        workdirDiff: "",
        model: "opencode/judge-model-fake",
      }),
    )

    // 0.9 * 0.6 + 0.8 * 0.4 = 0.86 against the 0.5 threshold.
    expect(result.scores).toEqual({ completeness: 0.9, correctness: 0.8 })
    expect(result.composite).toBeCloseTo(0.86, 10)
    expect(result.passed).toBe(true)
    expect(result.reasoning).toBe("Solid work")

    const requests = readRequests(bin)
    // The judge session is created titled, with no permission pre-grant.
    expect(requests.find((r) => r.name === "create")?.body).toEqual({ title: "judge" })
    // v2 carries the model on the session: it was selected before the prompt.
    expect(requests.find((r) => r.name === "model")?.body).toEqual({
      model: { providerID: "opencode", id: "judge-model-fake" },
    })
    // The prompt carried the built judge prompt: criteria and transcript.
    const promptBody = String(requests.find((r) => r.name === "prompt")?.body.text ?? "")
    expect(promptBody).toContain("expert evaluator")
    expect(promptBody).toContain("completeness")
    expect(promptBody).toContain("the agent shipped the feature")

    // One server instance, stopped with its port freed.
    const ports = readPorts(bin)
    expect(ports).toHaveLength(1)
    expect(await isListening("127.0.0.1", ports[0])).toBe(false)
  }, 30_000)

  test("retries once when the first reply is not JSON", async () => {
    const bin = tempDir("eval-fake-v2-judge-")
    writeJudgeBinary(bin, ["I cannot answer that.", VERDICT])
    const rubric = writeRubric(tempDir("eval-judge-"))

    const result = await withEnv({ PATH: `${bin}${delimiter}${process.env.PATH}` }, () =>
      judge({
        rubricPath: rubric,
        transcript: "the agent shipped the feature",
        workdirDiff: "",
        model: "opencode/judge-model-fake",
      }),
    )

    expect(result.composite).toBeCloseTo(0.86, 10)
    expect(result.passed).toBe(true)

    // The failed parse burned the first attempt: two server instances
    // (one per attempt), both stopped with their ports freed.
    const ports = readPorts(bin)
    expect(ports).toHaveLength(2)
    for (const port of ports) {
      expect(await isListening("127.0.0.1", port)).toBe(false)
    }
  }, 30_000)
})
