# OpenCode v2 (`opencode-ai@2.6.6`) wire ground truth

Task 1.1 fixtures for the `opencode-v2-driver` change: recordings and API
responses captured from a real `opencode-ai@2.6.6` server, to build the v2
transport, session, interaction, and records-parity work in tasks 2.x–4.x.

The server binary was installed once in an isolated prefix
(`/tmp/opencode/v2-record`) and driven in the scratch project
(`/tmp/opencode/v2-record-proj`) with all `XDG_*` homes redirected under the
project's `.xdg/` (see `start-server.sh`). No fixture here was synthesized:
everything is a byte-for-byte capture from the real binary, except the
redactions listed at the end.

## How these were captured

Three server runs against the same installed binary and project directory:

1. **Probe run** (first instance, pid 3063314): the catalog and shape
   probes — `config.json`, `models.json`, `agents.json`, `providers.json`,
   `info.json`, `model-default.json`, `session-probe.json`. This run also
   logged the default-model failures described under
   [Failures](#failures-the-recordings-do-and-do-not-show).
2. **Recording run** (second instance, started 18:01 local): `record.ts`
   drove five phases over the HTTP API — busy/idle, parent+child, form ask,
   permission ask — while recording every bus event; this run produced all
   32 `recordings/` captures, plus `openapi.json`,
   `noauth-openapi-401.json`, and `server-stdout.log`.
3. **Follow-up probe run** (third instance, run while packaging these
   fixtures via `old-path-probe.ts`): the old-path web-page probes, the
   unauthenticated `/api` 401, and `config-followup.json`.

Authentication everywhere is HTTP Basic with username `opencode` and the
one-time password the server prints on stdout (`record.ts` builds the
header; the password itself is redacted, see
[Redactions](#redactions)).

Every HTTP capture from `record.ts` and `old-path-probe.ts` is an envelope
`{status, contentType, body, text}`: `body` is the parsed JSON, or
`{_raw: <first 2000 characters>}` when the body is not JSON; `text` is the
raw body (bounded by the probe script).

## Ground-truth facts

Each fact below was verified against the files in this directory.

### Startup and readiness

From `server-stdout.log` — the entire stdout of the recording run's server,
two lines:

```
server listening on http://127.0.0.1:4766
server password <REDACTED>
```

- Readiness line: `server listening on http://<host>:<port>` — always the
  first line; gate startup on a line starting `server listening on`.
- The one-time password follows immediately on the second line as
  `server password <value>` (the value is a 43-character token in the
  original capture). Nothing else is printed on stdout.
- The server was started as `opencode serve --port 4766 --hostname
  127.0.0.1` from the project directory (`start-server.sh`); it binds
  loopback only when asked to.

### Authentication

- `Basic opencode:<password>` — username `opencode`, the stdout password
  (`record.ts`).
- Without the header, `/api` routes return **401** with JSON body
  `{"_tag":"UnauthorizedError","message":"Authentication required"}`
  (`noauth-api-session.json`).
- `/openapi.json` is *not* under `/api` but still requires auth: fetched
  without credentials it returns the same 401 body
  (`noauth-openapi-401.json`, captured during the recording run); fetched
  with credentials it returns the API document (`openapi.json`).
- `openapi.json` declares a `401 UnauthorizedError` response on the API
  routes; both reply routes and the event stream are among them.

### Old paths and the web page

- Paths outside `/api` return the web app, not an API error:
  `GET /`, `GET /session`, and `GET /event` each return **status 200,
  `text/html`**, the same SPA shell byte-for-byte
  (`old-path-root.json`, `old-path-session.json`, `old-path-event.json`:
  `<!doctype html>` with `boot.js`/`app.js`/`app_bg.wasm` preload links).
- `/session` and `/event` are the paths the v1 SDK calls, so a v1-style
  client against a v2 server gets HTML with status 200 where it expects
  JSON — the response-validation wrapper (task 2.4) must fail clearly on
  exactly this shape.
- The only non-`/api` path known to require auth is `/openapi.json`
  (above).

### The event stream

From `events-all.sse` (raw bytes) and `events-all.jsonl` (parsed, with
`record.ts`'s phase `marker` lines and its own receive timestamp `t`
added):

- `GET /api/event` with auth; frames are `data: {json}\n\n` with
  `: heartbeat` comment lines as keepalives.
- The first event is `server.connected` with a minimal envelope:
  `{"id": "...", "type": "server.connected", "data": {"stream":
  "<uuid>"}}` (no `created`, no `location`).
- Regular events are `{id: "evt_...", created, type, data,
  location?: {directory}, durable?}`. Session-scoped events carry
  `location.directory` = the project directory.
- `durable` is `{aggregateID: "<sessionID>", seq, version}` and appears on
  session-state events (`session.execution.*`, `session.created`,
  `session.renamed`, `session.step.*`, `session.text.started/ended`,
  `session.reasoning.started/ended`, `session.tool.called/success`,
  `session.inbox.*`, `session.model.selected`,
  `session.instructions.updated`). It is absent from delta events
  (`session.reasoning.delta`, `session.text.delta`),
  `session.usage.updated`, `form.*`, `permission.*`, and the one-shot
  `*.updated` catalog events.
- Other event types seen around a run: `session.created` (with `slug`,
  `version: "2.6.6"`, `projectID`), `session.model.selected`,
  `session.renamed`, `session.inbox.enqueued`/`delivered`,
  `session.tool.input.started`/`ended`, `session.tool.progress`,
  `shell.created`/`exited`, and one `*.updated` event per catalog
  (config, provider, model, agent, command, skill, plugin, …).

### Busy and idle

- Busy = `session.execution.started`; idle = `session.execution.succeeded`
  or `session.execution.failed`. All six executions in the recordings
  ended `succeeded` — **no `failed` example was recorded**; `failed` and
  `interrupted` are documented event variants in `openapi.json`
  (`session.execution.failed`, `session.execution.interrupted`).
- Both carry `data: {sessionID}` plus the `durable` flag, e.g.
  `{"type":"session.execution.started","data":{"sessionID":"ses_…"},
  "durable":{"aggregateID":"ses_…","seq":3,"version":1}}`.
- `POST /api/session/{id}/prompt` returns as soon as the message is
  queued — the response is the queued user message, not the completion
  (`prompt-response-*.json`; `openapi.json` says: "Returns once the
  message is queued, not when the agent finishes: wait with … the
  `session.execution.*` events, then read the reply with
  `GET /api/session/:sessionID/message`"). The busy-then-idle rule v1
  follows therefore maps to started-then-succeeded/failed on v2.

### Usage events

`session.usage.updated` (no `durable` flag) carries:

```json
{"sessionID": "ses_…", "cost": 0.0032021000000000003,
 "tokens": {"input": 5351, "output": 18, "reasoning": 70,
            "cache": {"read": 1792, "write": 0}}}
```

- One event per model call, not one per session: the busy-idle session
  shows two — one paired with `session.renamed` (the hidden `title`
  agent's call: cost 0.0000492, input 452) and one for the reply step
  (cost 0.0032021, input 5351, cache read 1792). The assistant message
  itself reports `cost: 0.0031529` and `tokens.input: 4899`
  (`messages-busy-idle.json`) — its own call's cost, excluding the title
  call.

### Form (question) ask flow

`form-source.txt` reads `model-ask-tool`: the model created the form via
the ask tool; the API-created fallback in `record.ts` never ran.

- The model-driven question tool is named **`question`**: the assistant
  message contains a tool part
  `{"type":"tool","name":"question","input":{"questions":[{"question":"Which color do you prefer?","header":"Color","options":[…]}]}}`
  (`messages-form-ask.json`).
- That call produces `form.created` and
  `GET /api/session/{id}/form` → `form-list.json`; the form:
  `{id: "frm_…", sessionID, title: "Questions",
  metadata: {kind: "question", tool: {messageID, id: <the tool call id>}},
  fields: [{key: "q0", title: "Color", description: "…", type: "string",
  options: [{value: "red", label: "red", description: "Red"}, …],
  custom: true}]}`; the detail route adds `state: {status: "pending"}`
  (`form-detail.json`).
- Reply: `POST /api/session/{id}/form/{formID}/reply` with body
  `{"answer":{"q0":"red"}}` (field key → chosen value; `Form.Reply` in
  `openapi.json` is `{answer: <map field key → value>}`, required,
  `additionalProperties: false`) returns **HTTP 204 with an empty body**
  (`form-reply-response.json`: `contentType: null`, `text: ""`).
- `form.replied` event: `{id, sessionID, answer: {"q0":"red"}}`. The tool
  call then completes (`session.tool.success` with the text "User has
  answered your questions …") and the session reaches
  `session.execution.succeeded`.

### Permission ask flow

- The ask tool is **`shell`**, not `bash`: `permission.asked` carries
  `{id: "per_…", sessionID, action: "shell",
  resources: ["echo permission-test-marker"], save: ["echo *"],
  source: {type: "tool", messageID, id: <the tool call id>}}`
  (`events-all.jsonl`, `permission-list.json`, `permission-detail.json`),
  and the assistant message's tool part is `{"type":"tool","name":"shell",
  "input":{"command":"echo permission-test-marker"}}`
  (`messages-permission-ask.json`).
- The config rule that triggers the ask is
  `{"action":"shell","resource":"*","effect":"ask"}` in `opencode.json`;
  `config-followup.json` shows the server resolving exactly that rule
  with the on-disk file the recording run used. (The first probe run's
  `config.json` snapshot shows `"action":"bash"` — the file still read
  `bash` at that earlier moment and was corrected before the recording
  run; the server does not normalize the action name, which is why the
  rule must say `shell` to match the tool.)
- Reply: `POST /api/session/{id}/permission/{requestID}/reply` with body
  `{"decision":"once"}` (`Permission.Reply` enum in `openapi.json`:
  `once | always | reject`, plus an optional `message`) returns
  **HTTP 204 with an empty body** (`permission-reply-response.json`).
- `permission.replied` event:
  `{sessionID, requestID, reply: "once"}`.

### Models and providers

- Tool-using phases used `deepseek-v4.1-flash-fast` on provider
  `opencode` (the OpenCode API; `providers.json`), selected per session
  via `POST /api/session/{id}/model` with
  `{"model":{"id":"deepseek-v4.1-flash-fast","providerID":"opencode"}}`,
  which returns **204 empty** (`select-model-*.json`); the
  `session.model.selected` event and the messages' `model` field confirm
  the selection (variant `default`).
- The server's default model is `river/river-1-base` on `openrouter` with
  `capabilities.tools: false` (`model-default.json`), which is why every
  phase explicitly selects a tool-capable model first — see
  [Failures](#failures-the-recordings-do-and-do-not-show).

### Sessions and messages

- `POST /api/session` (body `{}`, or `{parentID}` for a child) → 200
  `{data: {id: "ses_…", projectID, cost: 0,
  tokens: {input, output, reasoning, cache: {read, write}},
  time: {created, updated}, location: {directory}, parentID?}}`
  (`create-session-*.json`).
- `GET /api/session?parentID={id}` → `{data: [session…], cursor:
  {previous, next}}` with base64 cursor tokens; list entries add
  `model: {id, providerID, variant}`, `outcome: "succeeded"`,
  `time.busy`/`time.idle`, and `title`
  (`children-query.json`, `root-sessions-query.json`). The root query was
  taken during the children phase, so it shows the recording run's busy
  and parent sessions plus five leftover sessions from the probe run —
  the form and permission sessions did not exist yet.
- `GET /api/session/{id}/message` → `{data: [message…], cursor}`.
  Message `type`s: `user` (`text`), `assistant` (`agent: "build"`,
  `model`, `content: [{type: "reasoning"|"text"|"tool", …}]`, `finish`,
  `cost`, `tokens`), `idle` (`outcome`), and `model-switched` (`model`).
  Tool parts carry `{type: "tool", id: "call_…", name, executed,
  state: {status, input, content, metadata}, time: {created, ran,
  completed}}`.
- `session-probe.json` is the single-session `GET /api/session/{id}`
  shape (same as create's `data`), captured during the probe run.
- `info.json` (`GET /api/info`): `{version: "2.6.6", pid, hostname, urls,
  paths: {tmp}, capabilities: {persistentPty: true}}` — a candidate
  health check for the v2 transport.
- `agents.json` (`GET /api/agent`): 7 agents — `build` (primary),
  `general`/`explore` (subagents), and hidden primaries `compaction`,
  `title`, `summary`, `plan`.
- `models.json` (`GET /api/model`): the full 355-model catalog with
  capabilities and cost tables.

### Failures the recordings do and do not show

An honest note: the recordings themselves are clean — all six executions
ended `session.execution.succeeded`, and no error parts appear in any
`messages-*.json`. The failure ground truth comes from the probe run
*before* model selection was added to the flow: prompting on the default
model (`river/river-1-base`, `tools: false`) failed every time with

```
AI.Error.InvalidRequest: No endpoints found that support tool use.
Try disabling "edit". To learn more about provider routing, visit:
https://openrouter.ai/docs/guides/routing/provider-selection
```

(openrouter has no tool-capable endpoint for that model; the server logs
`Failed to drain Session` with that cause). That is why `record.ts`
selects `deepseek-v4.1-flash-fast` before every prompt, and why the v2
driver must not assume the server's default model can run the build
agent.

## Redactions

Three values were replaced in these copies (originals remain in the
scratch project, outside the repo):

1. **The one-time server password** (`server-stdout.log`) → `<REDACTED>`.
   It appeared in no other captured file (verified by grep across every
   file in this directory). No committed fixture may contain it
   (DRV-FR-002/009).
2. **A personal automation tool's instructions path**
   (`config.json`, `config-followup.json`) →
   `/home/jflowers/.local/share/<REDACTED>/instructions/org-names.md`.
   The server loads the file as a global instructions layer; the tool's
   name may not appear in this org's repositories, so the path component
   is redacted. The layer's *shape* — a document layer with an
   `instructions` path list — is unchanged.
3. **The opencode.ai workspace id** sent in the `x-opencode-org-id`
   provider header (`models.json`, `providers.json`) → `<REDACTED>`. An
   account identifier, not a credential; redacted out of caution.

## File inventory

### Event stream (recording run)

| File | What it is |
| --- | --- |
| `events-all.jsonl` | Every bus event of the recording run as parsed JSONL: one `{id, created, type, data, location?, durable?, t}` per line, with `{marker: "phase-…"}` separator lines inserted by `record.ts` (`t` is the recorder's receive time; `marker` lines are recorder bookkeeping, not server events). |
| `events-all.sse` | The same stream as raw SSE bytes from `GET /api/event`: `data: {json}` frames and `: heartbeat` keepalives, exactly as sent. |

### Per-phase API recordings

Each phase — busy-idle, parent, child, form-ask, permission-ask — has
four captures; all are `{status, contentType, body, text}` envelopes:

| File | What it is |
| --- | --- |
| `create-session-busy-idle.json`, `create-session-child.json`, `create-session-form-ask.json`, `create-session-parent.json`, `create-session-permission-ask.json` | `POST /api/session` response per phase (the child phase passes `parentID`). |
| `select-model-busy-idle.json`, `select-model-child.json`, `select-model-form-ask.json`, `select-model-parent.json`, `select-model-permission-ask.json` | `POST /api/session/{id}/model` response per phase — 204, empty. |
| `prompt-response-busy-idle.json`, `prompt-response-child.json`, `prompt-response-form-ask.json`, `prompt-response-parent.json`, `prompt-response-permission-ask.json` | `POST /api/session/{id}/prompt` response per phase — the queued user message, not the completion. |
| `messages-busy-idle.json`, `messages-child.json`, `messages-form-ask.json`, `messages-parent.json`, `messages-permission-ask.json` | `GET /api/session/{id}/message` after the phase completed. |
| `session-ids.json` | The five session IDs by phase role (busySid, parentSid, childSid, formSid, permSid). |
| `children-query.json` | `GET /api/session?parentID={parentSid}` — the child session entry. |
| `root-sessions-query.json` | `GET /api/session?parentID=null&limit=100` — 7 root sessions (2 from the recording run, 5 probe-run leftovers). |

### Form ask

| File | What it is |
| --- | --- |
| `form-source.txt` | `model-ask-tool` — the model created the form via the ask tool (the API fallback never ran). |
| `form-list.json` | `GET /api/session/{formSid}/form` — the pending form. |
| `form-detail.json` | `GET /api/session/{formSid}/form/{formID}` — adds `state: {status: "pending"}`. |
| `form-reply-response.json` | `POST …/form/{formID}/reply` with `{"answer":{"q0":"red"}}` — 204, empty body. |

### Permission ask

| File | What it is |
| --- | --- |
| `permission-list.json` | `GET /api/session/{permSid}/permission` — the pending request (`action: "shell"`). |
| `permission-detail.json` | `GET /api/session/{permSid}/permission/{requestID}`. |
| `permission-reply-response.json` | `POST …/permission/{requestID}/reply` with `{"decision":"once"}` — 204, empty body. |

### Catalog and shape probes

| File | What it is |
| --- | --- |
| `openapi.json` | `GET /openapi.json` with auth — the full API document (175 paths, all under `/api` plus `/auth/connect/{code}`). |
| `noauth-openapi-401.json` | `GET /openapi.json` without auth — the 401 `UnauthorizedError` body (raw body, no envelope). |
| `models.json` | `GET /api/model` — 355-model catalog with capabilities and cost tables (org-id header redacted). |
| `agents.json` | `GET /api/agent` — the 7-agent catalog. |
| `providers.json` | `GET /api/provider` — the provider catalog (org-id header redacted). |
| `model-default.json` | `GET /api/model/default` — `river/river-1-base` on `openrouter`, `tools: false`. |
| `config.json` | `GET /api/config` from the probe run — resolved config layers (snapshot taken while `opencode.json` still read `bash`). |
| `config-followup.json` | `GET /api/config` from the follow-up probe run — same layers with the recording run's on-disk `opencode.json` (`action: "shell"`). |
| `opencode.json` | The project config the recording and follow-up servers read: `permissions: [{action: "shell", resource: "*", effect: "ask"}]`. |
| `info.json` | `GET /api/info` — version, pid, urls, paths, capabilities. |
| `session-probe.json` | `GET /api/session/{id}` shape from the probe run. |
| `server-stdout.log` | The recording server's entire stdout: the readiness line and the (redacted) password line. |

### Provenance scripts

| File | What it is |
| --- | --- |
| `start-server.sh` | How the server was started for every run: isolated XDG homes, `serve --port 4766 --hostname 127.0.0.1`. |
| `record.ts` | The recording harness: SSE recorder + the five phases, password via `V2_PW` env only. |
| `old-path-probe.ts` | The follow-up probe: unauthenticated old-path and `/api` requests, plus an optional authed `GET /api/config` when `V2_PW` is set. |

### Follow-up probe outputs

| File | What it is |
| --- | --- |
| `old-path-root.json` | `GET /` — 200 `text/html`, the web app shell. |
| `old-path-session.json` | `GET /session` — 200 `text/html`, byte-identical shell (a v1 SDK path). |
| `old-path-event.json` | `GET /event` — 200 `text/html`, byte-identical shell (a v1 SDK path). |
| `noauth-api-session.json` | `GET /api/session` without auth — 401 `UnauthorizedError`. |
| `config-followup.json` | (listed above) the resolved config as the recording server saw it. |
