// Recording harness for opencode-ai 2.6.6 wire ground truth (task 1.1).
//
// Drives the REAL 2.6.6 server started by start-server.sh and records:
//   - every bus event (raw SSE bytes + parsed JSONL with phase markers)
//   - API responses for session create, prompt, form ask/reply, permission
//     ask/reply, message list, and the children query
//
// The server password arrives via V2_PW (never written to any artifact).
// Run from the scratch project dir: bun record.ts

import fs from "node:fs"
import path from "node:path"

const BASE = process.env.V2_BASE ?? "http://127.0.0.1:4766"
const PW = process.env.V2_PW
if (!PW) throw new Error("V2_PW is required")
const OUT = process.env.V2_OUT ?? path.join(import.meta.dir, "recordings")
fs.mkdirSync(OUT, { recursive: true })

const auth = "Basic " + Buffer.from(`opencode:${PW}`).toString("base64")
const jsonHeaders = { authorization: auth, "content-type": "application/json" }

// The default model (openrouter/river/river-1-base) has tools:false and the
// build agent's request always includes tools, so every phase selects a
// tool-capable model through POST /api/session/{id}/model. Recorded in
// select-model-*.json.
const TOOL_MODEL = { id: "deepseek-v4.1-flash-fast", providerID: "opencode" }

async function api(method: string, p: string, body?: unknown) {
  const res = await fetch(BASE + p, {
    method,
    headers: jsonHeaders,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    json = { _raw: text.slice(0, 2000) }
  }
  return { status: res.status, contentType: res.headers.get("content-type"), body: json, text }
}

// ---------------------------------------------------------------------------
// SSE event recorder
// ---------------------------------------------------------------------------
type Ev = { id: string; type: string; data: any; t: number }
const events: Ev[] = []
const ssePath = path.join(OUT, "events-all.sse")
const sseFd = fs.openSync(ssePath, "w")
const jsonlPath = path.join(OUT, "events-all.jsonl")
fs.writeFileSync(jsonlPath, "")

function recordEvent(ev: Ev) {
  events.push(ev)
  fs.appendFileSync(jsonlPath, JSON.stringify(ev) + "\n")
}

function mark(name: string) {
  fs.appendFileSync(jsonlPath, JSON.stringify({ marker: name, t: Date.now() }) + "\n")
}

const sseController = new AbortController()

async function startEventStream() {
  const res = await fetch(BASE + "/api/event", {
    headers: { authorization: auth },
    signal: sseController.signal,
  })
  if (!res.ok || !res.body) throw new Error(`event stream failed: ${res.status}`)
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buf = ""
  void (async () => {
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        const chunk = decoder.decode(value, { stream: true })
        fs.writeSync(sseFd, chunk)
        buf += chunk
        // SSE frames are separated by a blank line.
        let idx: number
        while ((idx = buf.indexOf("\n\n")) !== -1) {
          const frame = buf.slice(0, idx)
          buf = buf.slice(idx + 2)
          for (const line of frame.split("\n")) {
            if (line.startsWith("data: ")) {
              try {
                const ev = JSON.parse(line.slice(6))
                recordEvent({ ...ev, t: Date.now() })
              } catch {
                fs.appendFileSync(jsonlPath, JSON.stringify({ unparsed: line, t: Date.now() }) + "\n")
              }
            }
          }
        }
      }
    } catch (err) {
      fs.appendFileSync(jsonlPath, JSON.stringify({ streamError: String(err), t: Date.now() }) + "\n")
    }
  })()
  // Give the subscription time to attach before any phase starts.
  await new Promise((r) => setTimeout(r, 1500))
}

function eventHas(ev: Ev, needle: string): boolean {
  return JSON.stringify(ev.data ?? {}).includes(needle)
}

async function waitFor(
  types: string[],
  needle: string | null,
  timeoutMs: number,
  sinceIndex = 0,
): Promise<Ev | null> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    for (let i = sinceIndex; i < events.length; i++) {
      const ev = events[i]
      if (types.includes(ev.type) && (needle === null || eventHas(ev, needle))) return ev
    }
    await new Promise((r) => setTimeout(r, 250))
  }
  return null
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function save(name: string, data: unknown) {
  fs.writeFileSync(path.join(OUT, name), JSON.stringify(data, null, 1) + "\n")
}

// ---------------------------------------------------------------------------
// Phases
// ---------------------------------------------------------------------------
async function createSession(name: string, parentID?: string) {
  const res = await api("POST", "/api/session", parentID ? { parentID } : {})
  save(`create-session-${name}.json`, res)
  const sid = (res.body as any)?.data?.id
  if (!sid) throw new Error(`session create failed for ${name}: ${JSON.stringify(res.body).slice(0, 200)}`)
  return sid
}

async function selectModel(sid: string, model: { id: string; providerID: string }, name: string) {
  const res = await api("POST", `/api/session/${sid}/model`, { model })
  save(`select-model-${name}.json`, res)
}

async function prompt(sid: string, text: string, name: string) {
  const res = await api("POST", `/api/session/${sid}/prompt`, { text })
  save(`prompt-response-${name}.json`, res)
  return res
}

async function main() {
  console.log("recording: subscribing to event stream")
  await startEventStream()
  const streamStartIndex = 0

  // -- Phase: busy/idle + usage on a tool-capable model ----------------------
  console.log("phase: busy-idle")
  mark("phase-busy-idle")
  const busySid = await createSession("busy-idle")
  await selectModel(busySid, TOOL_MODEL, "busy-idle")
  const busyStart = events.length
  await prompt(busySid, "Reply with exactly the following text and nothing else: busy-idle-recording-ok", "busy-idle")
  const busyDone = await waitFor(
    ["session.execution.succeeded", "session.execution.failed"],
    busySid,
    120_000,
    busyStart,
  )
  console.log("busy-idle completion event:", busyDone?.type ?? "TIMEOUT")
  await sleep(1500)
  const busyMessages = await api("GET", `/api/session/${busySid}/message`)
  save("messages-busy-idle.json", busyMessages)

  // -- Phase: children -------------------------------------------------------
  console.log("phase: children")
  mark("phase-children")
  const parentSid = await createSession("parent")
  await selectModel(parentSid, TOOL_MODEL, "parent")
  const childStart = events.length
  await prompt(parentSid, "Reply with exactly the following text and nothing else: parent-ok", "parent")
  await waitFor(["session.execution.succeeded", "session.execution.failed"], parentSid, 120_000, childStart)
  const childSid = await createSession("child", parentSid)
  await selectModel(childSid, TOOL_MODEL, "child")
  const childPromptStart = events.length
  await prompt(childSid, "Reply with exactly the following text and nothing else: child-ok", "child")
  await waitFor(["session.execution.succeeded", "session.execution.failed"], childSid, 120_000, childPromptStart)
  await sleep(1500)
  const children = await api("GET", `/api/session?parentID=${parentSid}`)
  save("children-query.json", children)
  const rootList = await api("GET", `/api/session?parentID=null&limit=100`)
  save("root-sessions-query.json", rootList)
  const parentMessages = await api("GET", `/api/session/${parentSid}/message`)
  save("messages-parent.json", parentMessages)
  const childMessages = await api("GET", `/api/session/${childSid}/message`)
  save("messages-child.json", childMessages)

  // -- Phase: form ask (model-driven ask tool) -------------------------------
  console.log("phase: form-ask")
  mark("phase-form-ask")
  const formSid = await createSession("form-ask")
  await selectModel(formSid, { id: "deepseek-v4.1-flash-fast", providerID: "opencode" }, "form-ask")
  const formStart = events.length
  await prompt(
    formSid,
    "Use the ask tool to ask me this question with exactly these two options: 'Which color do you prefer?' with options 'red' and 'blue'. Do not answer the question yourself. Wait for my reply.",
    "form-ask",
  )
  let formCreated = await waitFor(["form.created"], formSid, 90_000, formStart)
  let formSource = "model-ask-tool"
  if (!formCreated) {
    // Fallback: create the form through the API (same wire shape) so the
    // reply route is still recorded from the real server.
    console.log("form-ask: model did not create a form; creating one via POST /api/session/{id}/form")
    formSource = "api-created"
    const created = await api("POST", `/api/session/${formSid}/form`, {
      title: "Which color do you prefer?",
      fields: [
        {
          key: "color",
          label: "Color",
          type: "select",
          options: [
            { label: "red", value: "red" },
            { label: "blue", value: "blue" },
          ],
        },
      ],
    })
    save("create-form-api.json", created)
    formCreated = await waitFor(["form.created"], formSid, 30_000, formStart)
  }
  console.log("form.created:", formCreated?.type ?? "TIMEOUT")
  const formList = await api("GET", `/api/session/${formSid}/form`)
  save("form-list.json", formList)
  const formID = (formList.body as any)?.data?.[0]?.id
  if (formID) {
    const detail = await api("GET", `/api/session/${formSid}/form/${formID}`)
    save("form-detail.json", detail)
    // Build the reply from the real field shape: first field key, first option value.
    const fields = (detail.body as any)?.data?.fields ?? (formList.body as any)?.data?.[0]?.fields ?? []
    const first = Array.isArray(fields) ? fields[0] : Object.values(fields ?? {})[0]
    let answerValue: unknown = "red"
    const f: any = first
    if (f && Array.isArray(f.options) && f.options.length > 0) {
      answerValue = f.options[0].value ?? f.options[0].label
    }
    const answerKey = f?.key ?? f?.id ?? "color"
    const replyRes = await api("POST", `/api/session/${formSid}/form/${formID}/reply`, {
      answer: { [answerKey]: answerValue },
    })
    save("form-reply-response.json", replyRes)
    const replyStart = events.length
    const replied = await waitFor(["form.replied", "form.cancelled"], formSid, 30_000, replyStart)
    console.log("form.replied:", replied?.type ?? "TIMEOUT")
    await waitFor(
      ["session.execution.succeeded", "session.execution.failed"],
      formSid,
      120_000,
      replyStart,
    )
    await sleep(1500)
    const formMessages = await api("GET", `/api/session/${formSid}/message`)
    save("messages-form-ask.json", formMessages)
  }
  fs.writeFileSync(path.join(OUT, "form-source.txt"), formSource + "\n")

  // -- Phase: permission ask (bash tool with effect=ask) ---------------------
  console.log("phase: permission-ask")
  mark("phase-permission-ask")
  const permSid = await createSession("permission-ask")
  await selectModel(permSid, { id: "deepseek-v4.1-flash-fast", providerID: "opencode" }, "permission-ask")
  const permStart = events.length
  await prompt(
    permSid,
    "Run this exact shell command using the shell tool and then report its output: echo permission-test-marker",
    "permission-ask",
  )
  const asked = await waitFor(["permission.asked"], permSid, 90_000, permStart)
  console.log("permission.asked:", asked?.type ?? "TIMEOUT")
  const permList = await api("GET", `/api/session/${permSid}/permission`)
  save("permission-list.json", permList)
  const requestID = (permList.body as any)?.data?.[0]?.id
  if (requestID) {
    const detail = await api("GET", `/api/session/${permSid}/permission/${requestID}`)
    save("permission-detail.json", detail)
    const replyStart = events.length
    const reply = await api("POST", `/api/session/${permSid}/permission/${requestID}/reply`, {
      decision: "once",
    })
    save("permission-reply-response.json", reply)
    const repliedEv = await waitFor(["permission.replied"], permSid, 30_000, replyStart)
    console.log("permission.replied:", repliedEv?.type ?? "TIMEOUT")
    await waitFor(
      ["session.execution.succeeded", "session.execution.failed"],
      permSid,
      120_000,
      replyStart,
    )
    await sleep(1500)
    const permMessages = await api("GET", `/api/session/${permSid}/message`)
    save("messages-permission-ask.json", permMessages)
  }

  // -- Wrap up ---------------------------------------------------------------
  mark("phase-end")
  await sleep(2000)
  sseController.abort()
  const ids = { busySid, parentSid, childSid, formSid, permSid }
  fs.writeFileSync(path.join(OUT, "session-ids.json"), JSON.stringify(ids, null, 1) + "\n")
  console.log("recordings in", OUT)
  console.log("session ids:", ids)
  console.log("total events:", events.length)
  void streamStartIndex
  // The open SSE fetch keeps bun's event loop alive; exit explicitly.
  process.exit(0)
}

void main()
