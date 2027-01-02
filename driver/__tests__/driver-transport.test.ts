/**
 * Unit tests for the transport seam in opencode-driver.ts.
 *
 * Tests cover:
 * - normalizeV1Event's mapping table: which raw v1 events become
 *   which normalized driver events, and which are ignored
 * - v1Transport's delegation: each transport operation reaching the
 *   SDK client with the arguments the v1 wire format expects
 * - normalizeV2Event's mapping table: the v2 execution and form
 *   events against their recorded payload shapes
 */

import { describe, expect, test } from "bun:test"
import type { OpencodeClient } from "@opencode-ai/sdk/v2"
import { v1Transport, v2Transport, type DriverEvent } from "../opencode-driver.ts"

/** A client double recording every call it receives. */
function recordingClient(responses: {
  messages?: unknown
  children?: unknown
} = {}) {
  const calls: Array<{ op: string; args: unknown }> = []
  const client = {
    global: {
      health: async () => {
        calls.push({ op: "health", args: null })
        return { data: { healthy: true } }
      },
    },
    config: {
      get: async () => {
        calls.push({ op: "config.get", args: null })
        return { data: { plugin: [] } }
      },
    },
    tool: {
      ids: async () => {
        calls.push({ op: "tool.ids", args: null })
        return { data: [] }
      },
    },
    app: {
      agents: async () => {
        calls.push({ op: "app.agents", args: null })
        return { data: [{ name: "build" }] }
      },
    },
    session: {
      create: async (params: unknown) => {
        calls.push({ op: "session.create", args: params })
        return { data: { id: "ses_1" } }
      },
      command: async (params: unknown) => {
        calls.push({ op: "session.command", args: params })
        return { data: {} }
      },
      messages: async (params: unknown) => {
        calls.push({ op: "session.messages", args: params })
        return { data: responses.messages ?? [] }
      },
      children: async (params: unknown) => {
        calls.push({ op: "session.children", args: params })
        return { data: responses.children ?? [] }
      },
    },
    event: {
      subscribe: async () => {
        calls.push({ op: "event.subscribe", args: null })
        return { stream: (async function* () {})() }
      },
    },
    question: {
      reply: async (params: unknown) => {
        calls.push({ op: "question.reply", args: params })
      },
      reject: async (params: unknown) => {
        calls.push({ op: "question.reject", args: params })
      },
    },
    permission: {
      reply: async (params: unknown) => {
        calls.push({ op: "permission.reply", args: params })
      },
    },
  }
  return { client: client as unknown as OpencodeClient, calls }
}

/** The raw v1 wire shape one event comes in. */
function v1(type: string, properties: Record<string, unknown> = {}) {
  return { type, properties }
}

describe("normalizeV1Event", () => {
  const t = v1Transport(recordingClient().client)

  test("maps session.status busy/idle/retry", () => {
    expect(t.normalizeEvent(v1("session.status", { sessionID: "s", status: { type: "busy" } }))).toEqual({
      kind: "busy",
      sessionID: "s",
      raw: expect.anything(),
    })
    expect(t.normalizeEvent(v1("session.status", { sessionID: "s", status: { type: "idle" } }))).toEqual({
      kind: "idle",
      sessionID: "s",
      raw: expect.anything(),
    })
    expect(
      t.normalizeEvent(v1("session.status", { sessionID: "s", status: { type: "retry", message: "backing off" } })),
    ).toEqual({ kind: "retry", sessionID: "s", message: "backing off", raw: expect.anything() })
  })

  test("ignores an unknown session.status type", () => {
    expect(t.normalizeEvent(v1("session.status", { sessionID: "s", status: { type: "waiting" } }))).toBeNull()
  })

  test("maps session.idle", () => {
    expect(t.normalizeEvent(v1("session.idle", { sessionID: "s" }))).toEqual({
      kind: "idle",
      sessionID: "s",
      raw: expect.anything(),
    })
  })

  test("maps session.error with data.message taking precedence", () => {
    const evt = t.normalizeEvent(
      v1("session.error", { sessionID: "s", error: { name: "ProviderError", data: { message: "rate limited" } } }),
    )
    expect(evt).toMatchObject({ kind: "session-error", sessionID: "s", name: "ProviderError", message: "rate limited" })
  })

  test("maps session.error falling back to message then name", () => {
    expect(t.normalizeEvent(v1("session.error", { sessionID: "s", error: { name: "Boom" } }))).toMatchObject({
      kind: "session-error",
      message: "Boom",
    })
    expect(t.normalizeEvent(v1("session.error", { sessionID: "s", error: {} }))).toMatchObject({
      kind: "session-error",
      message: "unknown error",
    })
  })

  test("maps question.asked into an AskContext with option labels", () => {
    const evt = t.normalizeEvent(
      v1("question.asked", {
        id: "q1",
        sessionID: "s",
        questions: [
          { header: "Commit approval", question: "Approve?", options: [{ label: "Approve" }, { label: "Reject" }] },
        ],
      }),
    )
    expect(evt).toMatchObject({
      kind: "question-asked",
      sessionID: "s",
      ask: {
        requestID: "q1",
        sessionID: "s",
        questions: [{ header: "Commit approval", question: "Approve?", options: ["Approve", "Reject"] }],
      },
    })
  })

  test("maps question.v2.asked through the same path", () => {
    expect(
      t.normalizeEvent(v1("question.v2.asked", { id: "q2", sessionID: "s", questions: [{ header: "h", question: "q" }] })),
    ).toMatchObject({ kind: "question-asked", ask: { requestID: "q2" } })
  })

  test("maps permission.asked and its v2 spelling", () => {
    expect(t.normalizeEvent(v1("permission.asked", { id: "p1", sessionID: "s", permission: "bash", patterns: ["rm *"] }))).toEqual({
      kind: "permission-asked",
      sessionID: "s",
      requestID: "p1",
      permission: "bash",
      patterns: ["rm *"],
      raw: expect.anything(),
    })
    expect(t.normalizeEvent(v1("permission.v2.asked", { id: "p2", sessionID: "s" }))).toMatchObject({
      kind: "permission-asked",
      requestID: "p2",
      permission: "unknown",
      patterns: [],
    })
  })

  test("maps question resolution to answered and rejected", () => {
    expect(
      t.normalizeEvent(v1("question.replied", { sessionID: "s", requestID: "q1", answers: [["Approve"]] })),
    ).toMatchObject({ kind: "question-resolved", status: "answered", requestID: "q1", answers: [["Approve"]] })
    expect(t.normalizeEvent(v1("question.v2.replied", { sessionID: "s", requestID: "q1" }))).toMatchObject({
      kind: "question-resolved",
      status: "answered",
    })
    expect(t.normalizeEvent(v1("question.rejected", { sessionID: "s", requestID: "q1" }))).toMatchObject({
      kind: "question-resolved",
      status: "rejected",
    })
    expect(t.normalizeEvent(v1("question.v2.rejected", { sessionID: "s", requestID: "q1" }))).toMatchObject({
      kind: "question-resolved",
      status: "rejected",
    })
  })

  test("ignores heartbeats, connect notices, and unknown event types", () => {
    expect(t.normalizeEvent(v1("server.heartbeat"))).toBeNull()
    expect(t.normalizeEvent(v1("server.connected"))).toBeNull()
    expect(t.normalizeEvent(v1("log.wrote", { sessionID: "s" }))).toBeNull()
    expect(t.normalizeEvent({ properties: {} })).toBeNull()
    expect(t.normalizeEvent(null)).toBeNull()
  })

  test("carries the raw event for external consumers", () => {
    const raw = v1("session.idle", { sessionID: "s" })
    const evt = t.normalizeEvent(raw) as Extract<DriverEvent, { kind: "idle" }>
    expect(evt.raw).toBe(raw)
  })
})

describe("v1Transport delegation", () => {
  test("health throws when the server reports no data", async () => {
    const t = v1Transport({ global: { health: async () => ({ data: undefined }) } } as unknown as OpencodeClient)
    await expect(t.health()).rejects.toThrow("Server health check failed")
  })

  test("createSession sends allowAll as the permission field and returns the id", async () => {
    const { client, calls } = recordingClient()
    const t = v1Transport(client)

    await expect(t.createSession("the title", true)).resolves.toBe("ses_1")
    await expect(t.createSession("other", false)).resolves.toBe("ses_1")
    const creates = calls.filter((c) => c.op === "session.create")
    expect(creates.map((c) => Object.keys(c.args as object))).toEqual([
      ["title", "permission"],
      ["title"],
    ])
    // The allow-all ruleset: every permission allowed on every pattern.
    const rules = (creates[0].args as { permission: Array<Record<string, string>> }).permission
    expect(rules.length).toBeGreaterThan(0)
    expect(rules.every((r) => r.action === "allow" && r.pattern === "*")).toBe(true)
    expect(rules.some((r) => r.permission === "bash")).toBe(true)
  })

  test("sendCommand maps args to arguments and includes model and agent only when set", async () => {
    const { client, calls } = recordingClient()
    const t = v1Transport(client)

    await t.sendCommand({ sessionID: "s", command: "finale-eval", args: "--x 1", model: "m", agent: "build" })
    await t.sendCommand({ sessionID: "s", command: "finale-eval", args: "" })

    expect(calls.filter((c) => c.op === "session.command")).toEqual([
      { op: "session.command", args: { sessionID: "s", command: "finale-eval", arguments: "--x 1", model: "m", agent: "build" } },
      { op: "session.command", args: { sessionID: "s", command: "finale-eval", arguments: "" } },
    ])
  })

  test("subscribeEvents returns the client's stream", async () => {
    const { client, calls } = recordingClient()
    const t = v1Transport(client)

    const result = await t.subscribeEvents()
    expect(typeof result.stream[Symbol.asyncIterator]).toBe("function")
    expect(calls.map((c) => c.op)).toEqual(["event.subscribe"])
  })

  test("interaction replies reach question and permission", async () => {
    const { client, calls } = recordingClient()
    const t = v1Transport(client)

    await t.questionReply("s", "q1", [["Approve"]])
    await t.questionReject("s", "q2")
    await t.permissionReply("s", "p1", "reject")

    expect(calls).toEqual([
      { op: "question.reply", args: { requestID: "q1", answers: [["Approve"]] } },
      { op: "question.reject", args: { requestID: "q2" } },
      { op: "permission.reply", args: { requestID: "p1", reply: "reject" } },
    ])
  })

  test("messages and children return the data arrays", async () => {
    const { client } = recordingClient({ messages: [{ info: {} }], children: [{ id: "child" }] })
    const t = v1Transport(client)

    await expect(t.messages("s")).resolves.toEqual([{ info: {} }])
    await expect(t.children("s")).resolves.toEqual([{ id: "child" }])
  })

  test("configPlugins, toolIds, and listAgents unwrap their data", async () => {
    const { client } = recordingClient()
    const t = v1Transport(client)

    await expect(t.configPlugins()).resolves.toEqual([])
    await expect(t.toolIds()).resolves.toEqual([])
    await expect(t.listAgents()).resolves.toEqual([{ name: "build" }])
  })
})

describe("normalizeV2Event", () => {
  const t = v2Transport("http://127.0.0.1:1", "v2-test-password")

  /** The raw v2 wire shape one event comes in: payload in `data`. */
  function v2(type: string, data: Record<string, unknown> = {}) {
    return { type, data }
  }

  test("maps the execution lifecycle to busy, idle, and error", () => {
    expect(t.normalizeEvent(v2("session.execution.started", { sessionID: "s" }))).toEqual({
      kind: "busy",
      sessionID: "s",
      raw: expect.anything(),
    })
    expect(t.normalizeEvent(v2("session.execution.succeeded", { sessionID: "s" }))).toEqual({
      kind: "idle",
      sessionID: "s",
      raw: expect.anything(),
    })
    expect(
      t.normalizeEvent(v2("session.execution.failed", { sessionID: "s", error: { type: "api_error", message: "boom" } })),
    ).toMatchObject({ kind: "session-error", sessionID: "s", name: "api_error", message: "boom" })
  })

  test("maps form.created to a question built from the recorded form shape", () => {
    // The recorded form payload (fixtures/v2/events-all.jsonl): the
    // created event carries the whole form, fields and all.
    const evt = t.normalizeEvent(
      v2("form.created", {
        form: {
          id: "frm_1",
          sessionID: "ses_1",
          title: "Questions",
          metadata: { kind: "question" },
          fields: [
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
          ],
          state: { status: "pending" },
        },
      }),
    )
    expect(evt).toMatchObject({
      kind: "question-asked",
      sessionID: "ses_1",
      ask: {
        requestID: "frm_1",
        sessionID: "ses_1",
        questions: [{ header: "Color", question: "Which color do you prefer?", options: ["red", "blue"] }],
      },
    })
  })

  test("maps form.replied and form.cancelled to question resolution", () => {
    expect(t.normalizeEvent(v2("form.replied", { id: "frm_1", sessionID: "ses_1", answer: { q0: "red" } }))).toMatchObject({
      kind: "question-resolved",
      sessionID: "ses_1",
      status: "answered",
      requestID: "frm_1",
      answers: { q0: "red" },
    })
    expect(t.normalizeEvent(v2("form.cancelled", { id: "frm_1", sessionID: "ses_1" }))).toMatchObject({
      kind: "question-resolved",
      sessionID: "ses_1",
      status: "rejected",
      requestID: "frm_1",
      answers: null,
    })
  })

  test("maps permission.asked with the recorded action and resources", () => {
    // The recorded payload (fixtures/v2/events-all.jsonl): v2 names
    // the permission "action" and the patterns "resources".
    expect(
      t.normalizeEvent(
        v2("permission.asked", {
          id: "per_1",
          sessionID: "ses_1",
          action: "shell",
          resources: ["echo permission-test-marker"],
          save: ["echo *"],
          source: { type: "tool", messageID: "msg_1", id: "call_1" },
        }),
      ),
    ).toEqual({
      kind: "permission-asked",
      sessionID: "ses_1",
      requestID: "per_1",
      permission: "shell",
      patterns: ["echo permission-test-marker"],
      raw: expect.anything(),
    })
  })

  test("ignores connect notices, chatter, and unknown payloads", () => {
    expect(t.normalizeEvent(v2("server.connected"))).toBeNull()
    expect(t.normalizeEvent(v2("session.text.delta", { sessionID: "s" }))).toBeNull()
    expect(t.normalizeEvent(v2("session.usage.updated", { sessionID: "s" }))).toBeNull()
    expect(t.normalizeEvent({ data: {} })).toBeNull()
    expect(t.normalizeEvent(null)).toBeNull()
  })
})
