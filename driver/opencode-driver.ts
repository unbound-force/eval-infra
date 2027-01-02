/**
 * OpenCode driver — manages server lifecycle, session creation,
 * command execution, and event-driven completion detection.
 *
 * Uses the @opencode-ai/sdk v2 API with SSE event streams
 * to detect command completion — the same signal that drives
 * the TUI progress bar.
 *
 * Ported from scripted/opencode-driver.ts with additions:
 * - onEvent callback for external event consumers (e.g., token capture)
 * - Configurable log format (json | human)
 */

import {
  createOpencodeClient,
  createOpencodeServer,
  type OpencodeClient,
} from "@opencode-ai/sdk/v2"
import { spawn, spawnSync } from "node:child_process"
import { OpenCode } from "@opencode/client"
import { connect } from "node:net"
import type { AnswerContext, AnswerPattern, AnswerResult } from "./answers.js"
import { findAnswer } from "./answers.js"
import { detectOpencodeVersion, type OpencodeVersionInfo, type Runner } from "./opencode-version.js"
import { collectTrajectory, type Trajectory } from "./trajectory.js"
import { withCwd } from "./workdir.js"

// ── Types ────────────────────────────────────────────────────

export interface DriverOptions {
  /** Project directory the server operates on */
  projectDir: string
  /** Port for the OpenCode server (default: 4096) */
  port?: number
  /** Server startup timeout in ms (default: 30_000) */
  timeout?: number
  /** How long stop() waits for the server's port to free, in ms (default: 30_000) */
  stopTimeout?: number
  /**
   * Callback invoked for every SSE event received during runCommand.
   * Enables external consumers (e.g., token-capture) to observe the
   * event stream without modifying driver internals.
   */
  onEvent?: (event: any) => void
  /**
   * Log output format.
   * - "human" (default): timestamped human-readable lines
   * - "json": structured JSON lines for machine consumption
   */
  logFormat?: "json" | "human"
  /**
   * Who answers the command's questions.
   * - "scripted" (default): this driver, from answer patterns. Sessions get
   *   allow-all permissions and asks from the root session are approved.
   * - "plugin": a plugin inside opencode (auto-question). The driver only
   *   records questions, runs under the configured permissions, and
   *   rejects any permission ask from any session so none can hang.
   */
  answerer?: "scripted" | "plugin"
  /** Patterns the scripted answerer matches, fixture ones first (default: ANSWER_PATTERNS). */
  answerPatterns?: AnswerPattern[]
  /** Agent to run commands as (default: opencode's default agent). */
  agent?: string
  /** How long a question may stay unanswered in plugin mode (default: 8 min). */
  questionTimeoutMs?: number
  /**
   * Builds the OpenCode server start() connects to. The default launches a
   * real SDK server; tests substitute a stub to observe the constructed
   * options (in particular the parsed OPENCODE_CONFIG_CONTENT wiring)
   * without spawning a process.
   */
  serverFactory?: (options: DriverServerOptions) => Promise<DriverServerHandle>
  /**
   * Tool ids the server must offer, or start() fails. A plugin that fails
   * to load is otherwise silent: it stays in the config and the run goes
   * on without it, so check for a tool the plugin registers.
   */
  requiredTools?: string[]
}

/** Options the driver hands to the server factory in start(). */
export interface DriverServerOptions {
  hostname: string
  port: number
  timeout: number
  /** Parsed profile config_override; undefined when no override is active. */
  config?: Record<string, unknown>
  /** Protocol major the probed binary speaks; selects the lifecycle. */
  major: 1 | 2
}

/** Server handle the factory returns; close() must stop the server. */
export interface DriverServerHandle {
  url: string
  close: () => void
  /**
   * Hard-stop escalation for stop()'s deadline; absent means close()
   * is all the server needs (the v1 SDK handle).
   */
  kill?: () => void
  /**
   * The v2 server's one-time auth password, captured from its stdout;
   * never logged, never put in errors unredacted.
   */
  password?: string
}

/** A question the command asked, and how it was resolved. */
export interface QuestionRecord {
  requestID: string
  sessionID: string
  questions: Array<{ header: string; question: string; options: string[] }>
  status: "pending" | "answered" | "rejected" | "unanswered"
  answers: unknown
  askedAt: number
}

/** A permission ask that configuration failed to decide. */
export interface PermissionRecord {
  sessionID: string
  permission: string
  patterns: string[]
}

/** What the session asked of its environment during a run. */
export interface Interactions {
  questions: QuestionRecord[]
  permissionAsks: PermissionRecord[]
}

export interface CommandResult {
  success: boolean
  /** Reason for failure (bail, error, timeout) */
  reason?: string
}

/**
 * PermissionRuleset for headless sessions — allow all tool operations.
 * Without this, the server auto-rejects bash, edit, write, etc.,
 * making it impossible for the agent to commit, push, or create PRs.
 */
const ALLOW_ALL_PERMISSIONS = [
  { permission: "bash", pattern: "*", action: "allow" as const },
  { permission: "edit", pattern: "*", action: "allow" as const },
  { permission: "read", pattern: "*", action: "allow" as const },
  { permission: "write", pattern: "*", action: "allow" as const },
  { permission: "glob", pattern: "*", action: "allow" as const },
  { permission: "grep", pattern: "*", action: "allow" as const },
  { permission: "webfetch", pattern: "*", action: "allow" as const },
  { permission: "task", pattern: "*", action: "allow" as const },
  { permission: "todowrite", pattern: "*", action: "allow" as const },
  { permission: "skill", pattern: "*", action: "allow" as const },
]

/**
 * Config type the SDK's createOpencodeServer expects. Derived from the
 * function's own signature ("@opencode-ai/sdk/v2" does not re-export
 * Config) so the cast inside the default factory is the single boundary
 * between the driver's Record<string, unknown> profile overrides and the
 * SDK's closed generated type.
 */
type SdkServerConfig = NonNullable<
  Parameters<typeof createOpencodeServer>[0]
>["config"]

/**
 * Default server factory: launches a real OpenCode server. v2 runs the
 * process directly (the v1 SDK cannot start a v2 server — its client
 * speaks the v1 protocol and v1-era routes answer HTML on v2); v1 keeps
 * the SDK. The SDK sets the server's OPENCODE_CONFIG_CONTENT to the
 * config option (default {}), replacing whatever the environment held,
 * so a profile's config_override must travel here to take effect — the
 * v2 spawn mirrors that exactly.
 */
/**
 * The version-selected server start: the detected major picks the
 * lifecycle — v2 spawns the binary, v1 defers to the SDK. The judge
 * starts its own instance through this same factory.
 */
export const defaultServerFactory = async (
  options: DriverServerOptions,
): Promise<DriverServerHandle> =>
  options.major === 2
    ? startV2Server(options)
    : createOpencodeServer({
        hostname: options.hostname,
        port: options.port,
        timeout: options.timeout,
        // Profile overrides are validated as JSON objects, but their keys are
        // free-form and the SDK's closed Config type cannot express that. This
        // is the single documented cast at the adapter boundary.
        config: options.config as SdkServerConfig,
      })

// ── v2 server lifecycle ──────────────────────────────────────

/** How much server output the live buffer keeps; the tail is what errors show. */
const V2_OUTPUT_LIMIT = 64 * 1024

/**
 * Bounded, redacting buffer over a spawning server's combined stdout
 * and stderr: keeps the last {@link V2_OUTPUT_LIMIT} bytes, marks the
 * cut with the dropped byte count, and strips every registered secret
 * from whatever it hands out.
 */
class LiveOutputBuffer {
  private tail = ""
  private truncated = false
  private dropped = 0
  private secrets: string[] = []

  /** Register a secret (the server password) to strip from all output. */
  redact(secret: string): void {
    if (secret) this.secrets.push(secret)
  }

  append(chunk: string): void {
    this.tail += chunk
    if (this.tail.length > V2_OUTPUT_LIMIT) {
      const cut = this.tail.length - V2_OUTPUT_LIMIT
      this.dropped += cut
      this.tail = this.tail.slice(cut)
      this.truncated = true
    }
  }

  /** The captured output, truncation-marked, every secret redacted. */
  text(): string {
    let out =
      (this.truncated
        ? `[... output truncated, ${this.dropped} bytes dropped, last ${V2_OUTPUT_LIMIT / 1024} KiB shown ...]\n`
        : "") + this.tail
    for (const secret of this.secrets) out = out.split(secret).join("<redacted>")
    return out
  }
}

/** A URL hostname with IPv6 brackets removed — the form address checks
 * and net.connect want; "[::1]" and "127.0.0.1" pass through correctly. */
export function bareHost(hostname: string): string {
  return hostname.replace(/^\[/, "").replace(/\]$/, "")
}

/** Whether a hostname the server announced is safe to talk to. */
function isLoopbackHost(hostname: string): boolean {
  const bare = bareHost(hostname)
  if (bare === "::1" || bare === "localhost") return true
  return /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(bare)
}

/**
 * Start a v2 server: spawn `opencode serve` in the working directory
 * (the driver's start() runs the factory under the project directory),
 * gate on the binary's own readiness line, and capture the one-time
 * password its second line carries. The handle's close() sends
 * SIGTERM; kill() escalates to SIGKILL at stop()'s deadline.
 */
function startV2Server(options: DriverServerOptions): Promise<DriverServerHandle> {
  // The recorded 2.6.6 server was started exactly this way: space-
  // separated flags, loopback bind, run from the project directory.
  const child = spawn("opencode", ["serve", "--port", String(options.port), "--hostname", "127.0.0.1"], {
    cwd: process.cwd(),
    // Same contract the v1 SDK holds: the config option replaces
    // whatever the environment carried, so a profile override wins.
    env: { ...process.env, OPENCODE_CONFIG_CONTENT: JSON.stringify(options.config ?? {}) },
    stdio: ["ignore", "pipe", "pipe"],
  })
  // A server the driver forgot must never hold the process open.
  child.unref()

  return new Promise<DriverServerHandle>((resolve, reject) => {
    const buffer = new LiveOutputBuffer()
    let announced: string | null = null
    let password: string | null = null
    let settled = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const finish = (fn: () => void) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      fn()
    }
    const fail = (err: Error) =>
      finish(() => {
        try {
          child.kill("SIGKILL")
        } catch {}
        reject(err)
      })

    const tryReady = () => {
      if (settled || announced === null || password === null) return
      // Loopback only: the server is authenticated with a one-time
      // password printed to stdout, so a bind beyond localhost leaks
      // the run's traffic (DRV-FR-002). The spawn requests 127.0.0.1;
      // this enforces what the binary actually announced.
      let url: URL
      try {
        url = new URL(announced)
      } catch {
        // A malformed readiness line must fail this gate like every
        // other bad start (DRV-FR-002): an uncaught throw here would
        // crash the data handler, leave start() unsettled, and orphan
        // the server holding its port.
        fail(
          new Error(
            `OpenCode server announced an unparseable address: ${JSON.stringify(announced)} — refusing to continue\n${buffer.text()}`,
          ),
        )
        return
      }
      if (!isLoopbackHost(url.hostname)) {
        fail(
          new Error(
            `OpenCode server announced a non-loopback address: ${announced} — refusing to continue\n${buffer.text()}`,
          ),
        )
        return
      }
      if (options.port > 0 && Number(url.port) !== options.port) {
        fail(new Error(`OpenCode server listening on port ${url.port}, expected ${options.port}\n${buffer.text()}`))
        return
      }
      finish(() =>
        resolve({
          url: announced as string,
          password: password as string,
          close: () => {
            try {
              child.kill("SIGTERM")
            } catch {}
          },
          kill: () => {
            try {
              child.kill("SIGKILL")
            } catch {}
          },
        }),
      )
    }

    /** Feed one stream's chunks into the buffer and the line parser. */
    const feeder = () => {
      let partial = ""
      return (chunk: string) => {
        buffer.append(chunk)
        partial += chunk
        // The live bound (DRV-FR-009) covers the parser's partial line
        // too: a binary that never emits a newline must not grow an
        // unbounded string beside the bounded ring.
        if (partial.length > V2_OUTPUT_LIMIT) {
          partial = partial.slice(partial.length - V2_OUTPUT_LIMIT)
        }
        const lines = partial.split("\n")
        partial = lines.pop() ?? ""
        for (const line of lines) {
          if (line.startsWith("server listening on ")) {
            announced = line.slice("server listening on ".length).trim()
          } else if (line.startsWith("server password ")) {
            const token = line.slice("server password ".length).trim()
            password = token
            buffer.redact(token)
          }
        }
        tryReady()
      }
    }

    timer = setTimeout(
      () => fail(new Error(`OpenCode server did not become ready within ${options.timeout / 1000}s:\n${buffer.text()}`)),
      options.timeout,
    )

    child.stdout?.setEncoding("utf-8")
    child.stderr?.setEncoding("utf-8")
    child.stdout?.on("data", feeder())
    child.stderr?.on("data", feeder())

    child.on("close", (code, signal) => {
      if (settled) return
      fail(
        new Error(
          `OpenCode server exited before listening (code ${code ?? "null"}${signal ? `, signal ${signal}` : ""}):\n${buffer.text()}`,
        ),
      )
    })
    child.on("error", (err) => {
      fail(new Error(`Failed to start OpenCode server: ${err.message}\n${buffer.text()}`))
    })
  })
}

// ── Transport ────────────────────────────────────────────────

/**
 * One server event as the transport's stream yields it — raw, in the
 * version's own wire shape, so external consumers (token capture) see
 * exactly what the server sent: v1 carries payloads in `properties`,
 * v2 in `data`.
 */
export type RawEvent = Record<string, unknown>

/** A question ask, normalized across versions. */
export interface AskContext {
  requestID: string
  sessionID: string
  questions: Array<{ header: string; question: string; options: string[] }>
}

/** Input to one command run, as the transport sends it. */
export interface CommandInput {
  sessionID: string
  command: string
  args: string
  model?: string
  agent?: string
}

/**
 * A raw prompt to send to a session, outside the command system —
 * the judge's single-turn call.
 */
export interface PromptInput {
  sessionID: string
  /** The prompt text. */
  text: string
  /** provider/model; v1 splits it into the prompt's model pair. */
  model?: string
}

/**
 * The driver's normalized view of one server event. The run loop is
 * version-blind: it switches on `kind`; each transport's normalizer
 * decides which raw events map to which kinds.
 */
export type DriverEvent =
  | { kind: "busy"; sessionID: string; raw: unknown }
  | { kind: "idle"; sessionID: string; raw: unknown }
  | { kind: "retry"; sessionID: string; message: string; raw: unknown }
  | { kind: "session-error"; sessionID: string; name: string; message: string; raw: unknown }
  | { kind: "question-asked"; sessionID: string; ask: AskContext; raw: unknown }
  | {
      kind: "question-resolved"
      sessionID: string
      status: "answered" | "rejected"
      requestID: string
      answers: unknown
      raw: unknown
    }
  | {
      kind: "permission-asked"
      sessionID: string
      requestID: string
      permission: string
      patterns: string[]
      raw: unknown
    }

/**
 * The version's operations behind one interface. Everything the driver
 * does to a server — lifecycle checks, sessions, commands, the event
 * stream, interactions, and the records assertions read — flows
 * through here, so consumers stay version-blind.
 */
export interface DriverTransport {
  /** Protocol major; selects payload shapes behind the operations. */
  readonly major: 1 | 2
  /** Fail unless the server reports healthy. */
  health(): Promise<void>
  /** The config's declared plugin list, for the startup log. */
  configPlugins(): Promise<unknown[]>
  /** Tool ids the server offers. */
  toolIds(): Promise<string[]>
  /** Agents as the running server resolved them. */
  listAgents(): Promise<Array<{ name: string; [key: string]: unknown }>>
  /** Create a session; `allowAll` pre-grants every permission (v1 wire). */
  createSession(title: string, allowAll: boolean): Promise<string>
  /** Fire a command; resolves when sent, not when the command finishes. */
  sendCommand(input: CommandInput): Promise<void>
  /**
   * Send a raw prompt. v1 resolves when the reply completes and
   * disables tools per prompt; v2 resolves when the prompt is
   * accepted — completion is the event stream's, and v2 has no
   * per-prompt tools switch.
   */
  sendPrompt(input: PromptInput): Promise<void>
  /** Open the raw event stream; live before sendCommand fires. */
  subscribeEvents(): Promise<{ stream: AsyncIterable<RawEvent> }>
  /**
   * Answer a question ask by request id, with option labels. v2 replies
   * are session-scoped; v1 ignores the session.
   */
  questionReply(sessionID: string, requestID: string, answers: string[][]): Promise<void>
  /** Reject a question ask by request id; v1 ignores the session. */
  questionReject(sessionID: string, requestID: string): Promise<void>
  /** Answer a permission ask; v1 ignores the session. */
  permissionReply(sessionID: string, requestID: string, decision: "once" | "always" | "reject"): Promise<void>
  /** Persisted messages for one session, raw per major. */
  messages(sessionID: string): Promise<unknown[]>
  /** Child sessions of one session. */
  children(sessionID: string): Promise<Array<{ id: string }>>
  /** Map one raw event to the normalized driver event, or null when ignored. */
  normalizeEvent(raw: unknown): DriverEvent | null
}

/**
 * Split "provider/model" into the v1 prompt's model pair; undefined
 * when no model was given. opencode's model IDs can contain "/" too,
 * so only the first one splits them.
 */
function splitPromptModel(
  model: string | undefined,
): { providerID: string; modelID: string } | undefined {
  if (!model) return undefined
  const slash = model.indexOf("/")
  if (slash <= 0) {
    throw new Error(`Prompt model must be provider/model, got: ${model}`)
  }
  return { providerID: model.slice(0, slash), modelID: model.slice(slash + 1) }
}

/**
 * The v1 transport: today's @opencode-ai/sdk client calls, extracted
 * unchanged behind the transport interface.
 */
export function v1Transport(client: OpencodeClient): DriverTransport {
  return {
    major: 1,
    async health() {
      const health = await client.global.health()
      if (!health.data) {
        throw new Error("Server health check failed")
      }
    },
    async configPlugins() {
      const config = await client.config.get()
      return (((config.data as Record<string, unknown>)?.plugin ?? []) as unknown[])
    },
    async toolIds() {
      return (((await client.tool.ids()).data ?? []) as string[])
    },
    async listAgents() {
      const res = await client.app.agents()
      return ((res.data ?? []) as Array<{ name: string; [key: string]: unknown }>)
    },
    async createSession(title, allowAll) {
      const res = await client.session.create({
        title,
        ...(allowAll ? { permission: ALLOW_ALL_PERMISSIONS } : {}),
      })
      if (!res.data) {
        throw new Error(`Failed to create session: ${JSON.stringify(res.error)}`)
      }
      return (res.data as { id: string }).id
    },
    sendCommand(input) {
      return client
        .session
        .command({
          sessionID: input.sessionID,
          command: input.command,
          arguments: input.args,
          // Without an explicit model the session runs on opencode's
          // configured default, not the model the run is fingerprinted with
          ...(input.model ? { model: input.model } : {}),
          ...(input.agent ? { agent: input.agent } : {}),
        })
        .then(() => undefined)
    },
    sendPrompt(input) {
      // The judge's single-turn call: the v1 prompt resolves when the
      // reply completes, and tools stay off so a judge never runs any.
      const model = splitPromptModel(input.model)
      return client
        .session
        .prompt({
          sessionID: input.sessionID,
          ...(model ? { model } : {}),
          tools: { "*": false },
          parts: [{ type: "text", text: input.text }],
        })
        .then(() => undefined)
    },
    async subscribeEvents() {
      return (await client.event.subscribe()) as unknown as { stream: AsyncIterable<RawEvent> }
    },
    async questionReply(_sessionID: string, requestID: string, answers: string[][]) {
      await client.question.reply({ requestID, answers })
    },
    async questionReject(_sessionID: string, requestID: string) {
      await client.question.reject({ requestID })
    },
    async permissionReply(_sessionID: string, requestID: string, decision: "once" | "always" | "reject") {
      await client.permission.reply({ requestID, reply: decision })
    },
    async messages(sessionID) {
      const res = await client.session.messages({ sessionID })
      return ((res.data ?? []) as unknown[])
    },
    async children(sessionID) {
      const res = await client.session.children({ sessionID })
      return ((res.data ?? []) as Array<{ id: string }>)
    },
    normalizeEvent: normalizeV1Event,
  }
}

// ── v2 transport ─────────────────────────────────────────────

/** How much of a failed response's body an error message carries. */
const V2_ERROR_BODY_LIMIT = 4 * 1024

/** The method and path a wrapped request ran, for error messages. */
function requestLine(input: RequestInfo | URL, init: RequestInit | undefined): { method: string; path: string } {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase()
  let path = url
  try {
    const parsed = new URL(url)
    path = parsed.pathname + parsed.search
  } catch {
    // Not a URL — report it as-is.
  }
  return { method, path }
}

/**
 * Body prefix an error quotes: bounded and control-character escaped
 * (DRV-FR-003). A raw multi-line HTML body garbles the CI log a
 * mis-versioned-server diagnosis depends on; JSON escaping keeps the
 * evidence readable, the same discipline the version probe's bounded
 * evidence uses (opencode-version.ts).
 */
function quoteBody(body: string): string {
  return JSON.stringify(body.slice(0, V2_ERROR_BODY_LIMIT))
}

/**
 * The v2 response-validation wrapper: one shared fetch that fails a
 * non-2xx status or a non-JSON body with the status, method, path,
 * content type, and a bounded, escaped body prefix. Successful
 * streams (SSE) and empty bodies pass through untouched. Without
 * this, a mis-versioned server answers an API route with an HTML web
 * page (status 200) and the generated client dies in a JSON parse far
 * from the cause.
 */
function checkedFetch(): typeof globalThis.fetch {
  const wrapped = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const res = await globalThis.fetch(input, init)
      if (res.status === 204) return res
      const contentType = res.headers.get("content-type") ?? ""
      // SSE passes through only on success: a non-2xx handshake that
      // claims event-stream must fail like any other call, not hide
      // behind the stream bypass (DRV-FR-003).
      if (res.ok && contentType.includes("text/event-stream")) return res
      const { method, path } = requestLine(input, init)
      if (!res.ok) {
        const body = await res.text().catch(() => "")
        throw new Error(
          `OpenCode v2 API call failed: ${method} ${path} — ${res.status} ${res.statusText} (${contentType || "no content-type"}): ${quoteBody(body)}`,
        )
      }
      if (contentType.includes("json")) return res
      // 2xx without JSON: only an empty body is acceptable — the real
      // server answers some void routes with no content-type at all.
      const body = await res.clone().text().catch(() => "")
      if (body.length === 0) return res
      throw new Error(
        `OpenCode v2 API returned non-JSON (${contentType || "no content-type"}) for ${method} ${path}: ${quoteBody(body)}`,
      )
    },
    // Bun's fetch extension: delegate, the wrapper adds nothing to it.
    {
      preconnect: (url: string | URL | Request) => {
        if (typeof url === "string" || url instanceof URL) globalThis.fetch.preconnect?.(url)
      },
    },
  )
  return wrapped as typeof globalThis.fetch
}

/**
 * Wrap an async iterable whose producer starts on the first next():
 * pull that first next() now, so the SSE connection is live before the
 * driver fires its command — a subscriber attached after
 * session.execution.started never sees it — and forward teardown so
 * the underlying subscriber unsubscribes when the driver's loop exits.
 */
function eagerStream(source: AsyncIterable<RawEvent>): AsyncIterable<RawEvent> {
  return {
    [Symbol.asyncIterator]() {
      const iterator = source[Symbol.asyncIterator]()
      let queued: Promise<IteratorResult<RawEvent>> | null = iterator.next()
      return {
        next: () => {
          const pending = queued ?? iterator.next()
          queued = null
          return pending
        },
        return: (value?: unknown) =>
          iterator.return?.(value as never) ?? Promise.resolve({ done: true as const, value: undefined }),
      }
    },
  }
}

/** Split the driver's "provider/model" string into v2's model ref. */
function v2Model(model: string): { id: string; providerID: string } {
  const slash = model.indexOf("/")
  if (slash <= 0) {
    throw new Error(`v2 model must be "provider/model", got: ${model}`)
  }
  return { providerID: model.slice(0, slash), id: model.slice(slash + 1) }
}

/**
 * v2's session-scoped allow-all: rules arrive at session create, in
 * the {action, resource, effect} shape the recorded 2.6.6 server
 * resolves. The permission-ask tool is `shell` on v2 (v1 called it
 * `bash`); the other v1 names ride along harmlessly — the server does
 * not normalize action names, so an unmatched rule simply never fires.
 */
const V2_ALLOW_ALL_PERMISSIONS = [
  "shell",
  "bash",
  "edit",
  "read",
  "write",
  "glob",
  "grep",
  "webfetch",
  "task",
  "todowrite",
  "skill",
].map((action) => ({ action, resource: "*", effect: "allow" as const }))

/**
 * The v2 transport: @opencode/client behind basic auth (`opencode` plus
 * the password the server printed on stdout) and the checked fetch.
 * Every operation speaks the v2 wire — session-scoped form replies,
 * paginated messages, model and agent selected per session — while the
 * driver above stays version-blind.
 */
export function v2Transport(baseUrl: string, password: string): DriverTransport {
  const auth = Buffer.from(`opencode:${password}`).toString("base64")
  const client = OpenCode.make({
    baseUrl,
    headers: { Authorization: `Basic ${auth}` },
    fetch: checkedFetch(),
  })
  return {
    major: 2,
    async health() {
      await client.server.info()
    },
    async configPlugins() {
      const entries = await client.config.get()
      const plugins: unknown[] = []
      for (const entry of Array.isArray(entries) ? entries : []) {
        const declared = (entry as { info?: Record<string, unknown> })?.info?.plugin
        if (Array.isArray(declared)) plugins.push(...declared)
      }
      return plugins
    },
    toolIds() {
      // Verified against the recorded openapi.json: 2.6.6 exposes no
      // tool-listing route, so a fixture requiring tools on v2 fails
      // here with the reason instead of a silent pass.
      return Promise.reject(
        new Error("OpenCode 2.6.6 exposes no tool-listing route; requiredTools cannot be verified against a v2 server"),
      )
    },
    async listAgents() {
      const res = await client.agent.list()
      return (res.data ?? []) as Array<{ name: string; [key: string]: unknown }>
    },
    async createSession(title, allowAll) {
      const session = await client.session.create({
        title,
        ...(allowAll ? { permissions: V2_ALLOW_ALL_PERMISSIONS } : {}),
      })
      return session.id
    },
    async sendCommand(input) {
      // v2 carries model and agent per session, not per command: select
      // before firing, as the recorded flow did.
      if (input.agent) await client.session.switchAgent({ sessionID: input.sessionID, agent: input.agent })
      if (input.model) await client.session.switchModel({ sessionID: input.sessionID, model: v2Model(input.model) })
      await client.session.command({ sessionID: input.sessionID, name: input.command, text: input.args })
    },
    async sendPrompt(input) {
      // v2 carries the model on the session, and its prompt API has no
      // per-prompt tools switch (verified against the recorded 2.6.6
      // openapi): select the model first, and let the prompt's own
      // instructions keep the judge from running tools.
      if (input.model) {
        await client.session.switchModel({ sessionID: input.sessionID, model: v2Model(input.model) })
      }
      await client.session.prompt({ sessionID: input.sessionID, text: input.text })
    },
    async subscribeEvents() {
      const source = client.event.subscribe() as unknown as AsyncIterable<RawEvent>
      return { stream: eagerStream(source) }
    },
    async questionReply(sessionID, requestID, answers) {
      // v2 asks through forms: fetch the form's fields, match the
      // selected labels against each field's options, and answer with
      // option VALUES keyed by field key.
      const detail = await client.session.form.get({ sessionID, formID: requestID })
      const labels = answers.flat()
      const answer: Record<string, string | number | boolean | ReadonlyArray<string>> = {}
      for (const field of (detail.fields ?? []) as Array<Record<string, unknown>>) {
        const key = String(field.key ?? "")
        if (!key) continue
        const type = String(field.type ?? "string")
        const options = (field.options ?? []) as Array<{ value: string; label: string }>
        const matches = options.filter((o) => labels.includes(o.label) || labels.includes(o.value))
        if (type === "multiselect") {
          if (matches.length > 0) answer[key] = matches.map((m) => m.value)
        } else if (matches.length > 0) {
          answer[key] = matches[0].value
        } else if (labels.length > 0) {
          answer[key] =
            type === "boolean"
              ? /^(true|yes|1)$/i.test(labels[0])
              : type === "number" || type === "integer"
                ? Number(labels[0])
                : labels[0]
        }
      }
      await client.session.form.reply({ sessionID, formID: requestID, answer })
    },
    async questionReject(sessionID, requestID) {
      await client.session.form.cancel({ sessionID, formID: requestID })
    },
    async permissionReply(sessionID, requestID, decision) {
      await client.permission.reply({ sessionID, requestID, decision })
    },
    async messages(sessionID) {
      const all: unknown[] = []
      let cursor: string | undefined
      do {
        // `order` goes on the first page only: the cursor carries it, and
        // v2 answers 400 InvalidCursorError when the two are combined.
        const res = await client.message.list({ sessionID, ...(cursor ? { cursor } : { order: "asc" as const }) })
        all.push(...(res.data ?? []))
        cursor = res.cursor?.next ?? undefined
      } while (cursor)
      return all
    },
    async children(sessionID) {
      const all: Array<{ id: string }> = []
      let cursor: string | undefined
      do {
        const res = await client.session.list({ parentID: sessionID, ...(cursor ? { cursor } : {}) })
        all.push(...((res.data ?? []) as Array<{ id: string }>))
        cursor = res.cursor?.next ?? undefined
      } while (cursor)
      return all
    },
    // Tasks 3.1–3.3: the execution lifecycle drives the busy-then-idle
    // completion rule; form events carry the questions; permission
    // events carry the asks both answerer modes reply to.
    normalizeEvent: normalizeV2Event,
  }
}

/**
 * The transport for a started server: v2 speaks the checked-fetch
 * client authenticated with the server's one-time password; v1 speaks
 * the SDK client. The one construction point for the version branch —
 * the driver's start() and the judge's own instance both come here.
 */
export function transportFor(
  server: DriverServerHandle,
  version: OpencodeVersionInfo,
  projectDir: string,
): DriverTransport {
  if (version.major === 2) {
    if (!server.password) {
      throw new Error("v2 server started without a password — cannot authenticate")
    }
    return v2Transport(server.url, server.password)
  }
  return v1Transport(
    createOpencodeClient({
      baseUrl: server.url,
      directory: projectDir,
    }),
  )
}

// ── Event normalization ───────────────────────────────────────

/**
 * The v1 event mapping, extracted from today's run loop: v1 events
 * carry their payload in `properties` and signal completion through
 * `session.status` busy/idle/retry (the signal behind the TUI
 * progress bar), with dedicated `session.idle` and `session.error`
 * events alongside.
 */
function normalizeV1Event(raw: unknown): DriverEvent | null {
  const evt = raw as { type?: unknown } | null
  const type = typeof evt?.type === "string" ? evt.type : ""
  // Heartbeats and non-session events never reach the loop.
  if (!type || type === "server.heartbeat" || type === "server.connected") return null
  const props = ((evt as { properties?: Record<string, unknown> }).properties ?? {}) as Record<string, unknown>
  const sessionID = String(props.sessionID ?? "")

  switch (type) {
    case "session.status": {
      const status = (props.status ?? {}) as { type?: string; message?: string }
      if (status.type === "busy") return { kind: "busy", sessionID, raw }
      if (status.type === "idle") return { kind: "idle", sessionID, raw }
      if (status.type === "retry") {
        return { kind: "retry", sessionID, message: String(status.message ?? ""), raw }
      }
      return null
    }
    case "session.idle":
      return { kind: "idle", sessionID, raw }
    case "session.error": {
      const err = (props.error ?? {}) as {
        name?: string
        message?: string
        data?: { message?: string }
      }
      const message = String(err.data?.message ?? err.message ?? err.name ?? "unknown error")
      return { kind: "session-error", sessionID, name: String(err.name ?? "Error"), message, raw }
    }
    case "question.asked":
    case "question.v2.asked":
      return { kind: "question-asked", sessionID, ask: v1AskContext(props), raw }
    case "permission.asked":
    case "permission.v2.asked":
      return {
        kind: "permission-asked",
        sessionID,
        requestID: String(props.id ?? ""),
        permission: String(props.permission ?? "unknown"),
        patterns: (props.patterns ?? []) as string[],
        raw,
      }
    case "question.replied":
    case "question.v2.replied":
      return {
        kind: "question-resolved",
        sessionID,
        status: "answered",
        requestID: String(props.requestID ?? ""),
        answers: props.answers ?? null,
        raw,
      }
    case "question.rejected":
    case "question.v2.rejected":
      return {
        kind: "question-resolved",
        sessionID,
        status: "rejected",
        requestID: String(props.requestID ?? ""),
        answers: props.answers ?? null,
        raw,
      }
    default:
      return null
  }
}

/** Normalize a v1 question.asked payload into an {@link AskContext}. */
function v1AskContext(props: Record<string, unknown>): AskContext {
  const questions = (props.questions ?? []) as Array<Record<string, unknown>>
  return {
    requestID: String(props.id ?? ""),
    sessionID: String(props.sessionID ?? ""),
    questions: questions.map((q) => ({
      header: String(q?.header ?? ""),
      question: String(q?.question ?? ""),
      options: ((q?.options ?? []) as Array<{ label?: unknown }>).map((o) => String(o?.label ?? "")),
    })),
  }
}

/**
 * The v2 event mapping, from the recorded 2.6.6 stream: completion is
 * signaled by the execution lifecycle events — v2 emits no
 * session.status — with the payload in `data` rather than `properties`.
 * Everything else on the stream — chatter, deltas, heartbeats — leaves
 * the loop's sight.
 */
function normalizeV2Event(raw: unknown): DriverEvent | null {
  const evt = raw as { type?: unknown } | null
  const type = typeof evt?.type === "string" ? evt.type : ""
  if (!type || type === "server.connected") return null
  const data = ((evt as { data?: Record<string, unknown> }).data ?? {}) as Record<string, unknown>

  switch (type) {
    case "session.execution.started":
      return { kind: "busy", sessionID: String(data.sessionID ?? ""), raw }
    case "session.execution.succeeded":
      return { kind: "idle", sessionID: String(data.sessionID ?? ""), raw }
    case "session.execution.failed": {
      const err = (data.error ?? {}) as { type?: string; message?: string }
      return {
        kind: "session-error",
        sessionID: String(data.sessionID ?? ""),
        name: String(err.type ?? "Error"),
        message: String(err.message ?? "unknown error"),
        raw,
      }
    }
    // v2 asks through forms: the created event carries the full form —
    // id, session, and fields — so the AskContext needs no follow-up
    // fetch. Field titles and descriptions play the header and question.
    case "form.created": {
      const form = (data.form ?? {}) as Record<string, unknown>
      const fields = (form.fields ?? []) as Array<Record<string, unknown>>
      return {
        kind: "question-asked",
        sessionID: String(form.sessionID ?? ""),
        ask: {
          requestID: String(form.id ?? ""),
          sessionID: String(form.sessionID ?? ""),
          questions: fields.map((f) => ({
            header: String(f?.title ?? ""),
            question: String(f?.description ?? ""),
            options: ((f?.options ?? []) as Array<{ label?: unknown; value?: unknown }>).map((o) =>
              String(o?.label ?? o?.value ?? ""),
            ),
          })),
        },
        raw,
      }
    }
    // v2 names the permission "action" and the patterns "resources".
    case "permission.asked":
      return {
        kind: "permission-asked",
        sessionID: String(data.sessionID ?? ""),
        requestID: String(data.id ?? ""),
        permission: String(data.action ?? ""),
        patterns: ((data.resources ?? []) as unknown[]).map(String),
        raw,
      }
    case "form.replied":
      return {
        kind: "question-resolved",
        sessionID: String(data.sessionID ?? ""),
        status: "answered",
        requestID: String(data.id ?? ""),
        answers: data.answer ?? null,
        raw,
      }
    case "form.cancelled":
      return {
        kind: "question-resolved",
        sessionID: String(data.sessionID ?? ""),
        status: "rejected",
        requestID: String(data.id ?? ""),
        answers: null,
        raw,
      }
    default:
      return null
  }
}

// ── Driver class ─────────────────────────────────────────────

export class OpencodeDriver {
  private server: DriverServerHandle | null = null
  private client: OpencodeClient | null = null
  /** Set when the version's own transport is built (v2); the v1 transport derives from `client`. */
  private transportImpl: DriverTransport | null = null
  private version: OpencodeVersionInfo | null = null
  private projectDir: string
  private port: number
  private timeout: number
  private stopTimeoutMs: number
  private onEvent?: (event: any) => void
  private logFn: (msg: string) => void
  private answerer: "scripted" | "plugin"
  private answerPatterns?: AnswerPattern[]
  private agent?: string
  private readonly requiredTools: string[]
  private questionTimeoutMs: number
  private readonly serverFactory: (
    options: DriverServerOptions,
  ) => Promise<DriverServerHandle>
  readonly interactions: Interactions = { questions: [], permissionAsks: [] }

  constructor(opts: DriverOptions) {
    this.projectDir = opts.projectDir
    this.port = opts.port ?? 4096
    this.timeout = opts.timeout ?? 30_000
    this.stopTimeoutMs = opts.stopTimeout ?? 30_000
    this.onEvent = opts.onEvent
    this.answerer = opts.answerer ?? "scripted"
    this.answerPatterns = opts.answerPatterns
    this.agent = opts.agent
    this.requiredTools = opts.requiredTools ?? []
    this.questionTimeoutMs = opts.questionTimeoutMs ?? 8 * 60_000
    this.serverFactory = opts.serverFactory ?? defaultServerFactory
    // Configurable log format — "json" emits structured JSON lines,
    // "human" (default) emits timestamped human-readable lines.
    this.logFn = opts.logFormat === "json" ? logJson : logHuman
  }

  // ── Server lifecycle ───────────────────────────────────────

  async start(): Promise<void> {
    this.logFn("Starting OpenCode server...")
    // The protocol is a property of the binary, decided before any
    // server starts: a v1 SDK start against a v2 binary dies at the
    // readiness gate, and v1-era routes answer 200 with HTML on v2.
    // An unreadable or unmapped version fails start here (DRV-FR-001).
    const version = detectOpencodeVersion(probeRunner, this.projectDir)
    this.version = version
    this.logFn(`OpenCode ${version.version} — v${version.major} protocol`)
    // The server runs in the project directory, not the driver's. Shell
    // expansions in a command template (!`cmd`) run in the server
    // process's cwd, not the session's directory, so a server started
    // elsewhere reads and runs against the wrong tree.
    this.server = await withCwd(this.projectDir, () =>
      this.serverFactory({
        hostname: "127.0.0.1",
        port: this.port,
        timeout: this.timeout,
        // Parsed profile override; undefined when no override is active.
        // The default factory forwards this to the SDK, which sets the
        // server's OPENCODE_CONFIG_CONTENT from it — replacing whatever the
        // environment held — so a profile's config_override takes effect
        // here and only here. The v2 spawn mirrors that contract.
        config: inlineConfig(process.env.OPENCODE_CONFIG_CONTENT),
        major: version.major,
      }),
    )
    this.logFn(`Server listening at ${this.server.url}`)

    this.transportImpl = transportFor(this.server, version, this.projectDir)
    const transport = this.transportImpl

    // Verify health
    await transport.health()
    this.logFn("Server healthy")

    // Record what the config declares, so a run states its own environment.
    // Declared is not loaded: requiredTools is what proves a plugin is live.
    const plugins = await transport.configPlugins()
    this.logFn(`Plugins: ${plugins.map((p: unknown) => (Array.isArray(p) ? p[0] : p)).join(", ") || "none"}`)

    const required = this.requiredTools
    if (required.length > 0) {
      const ids = await transport.toolIds()
      const missing = required.filter((tool) => !ids.includes(tool))
      if (missing.length > 0) {
        throw new Error(`Required tools not offered: ${missing.join(", ")}`)
      }
      this.logFn(`Required tools present: ${required.join(", ")}`)
    }
  }

  /**
   * Stop the server and wait until its port is free. The SDK's close()
   * sends one SIGTERM and returns; opencode can miss it while shutting
   * down a busy session and keep the port, so the next fixture's server
   * cannot start. Re-send the signal until the port is free.
   */
  async stop(): Promise<void> {
    if (!this.server) return
    const server = this.server
    this.server = null
    this.client = null
    this.transportImpl = null
    this.logFn("Stopping OpenCode server...")
    const { hostname, port } = new URL(server.url)
    const deadline = Date.now() + this.stopTimeoutMs
    let next = 0
    // A URL hostname may be bracketed IPv6 ("[::1]"), which net.connect
    // cannot resolve — strip the brackets or the poll never sees the
    // server and no signal is ever sent.
    while (await isListening(bareHost(hostname), Number(port))) {
      if (Date.now() >= deadline) {
        // Escalate before giving up: a v2 server that missed every
        // SIGTERM gets a SIGKILL here, so its port dies with it.
        server.kill?.()
        this.logFn(`OpenCode server at ${server.url} still running ${this.stopTimeoutMs / 1000}s after stop`)
        return
      }
      if (Date.now() >= next) {
        server.close()
        next = Date.now() + STOP_RESIGNAL_MS
      }
      await sleep(STOP_POLL_MS)
    }
  }

  // ── Session lifecycle ──────────────────────────────────────

  async createSession(title: string): Promise<string> {
    const scripted = this.answerer === "scripted"
    const id = await this.transport().createSession(title, scripted)
    this.logFn(`Created session ${id} — "${title}" (${scripted ? "all permissions allowed" : "configured permissions"})`)
    return id
  }

  // ── Command execution via SSE events ───────────────────────

  /**
   * Send a slash command and wait for completion using the SSE
   * event stream — the same signal that drives the TUI progress bar.
   *
   * The transport's normalizer maps each raw event to the version-
   * blind driver event (busy, idle, retry, session-error,
   * question-asked, question-resolved, permission-asked); this loop
   * is the same for every version: busy-then-idle completes the
   * command, questions are answered or rejected, permissions are
   * approved (scripted) or rejected (plugin).
   */
  async runCommand(
    sessionID: string,
    command: string,
    args: string,
    answerCtx: AnswerContext,
    commandTimeout = 15 * 60_000,
    model?: string,
  ): Promise<CommandResult> {
    const transport = this.transport()

    this.logFn(`Sending /${command} ${args.slice(0, 80)}...${model ? ` (model: ${model})` : ""}`)

    // Subscribe to SSE events — must create a new subscription per
    // command because the async generator is consumed and exhausted
    // when we break out of the for-await loop.
    const sseResult = await transport.subscribeEvents()

    // Fire the command without awaiting — sendCommand resolves when
    // the command is sent, but we want to process SSE events
    // concurrently. The SSE stream tells us when it's done.
    transport
      .sendCommand({
        sessionID,
        command,
        args,
        model,
        agent: this.agent,
      })
      .catch((err: unknown) => {
        this.logFn(`Command error (non-fatal): ${err}`)
      })

    // Process events until the transport reports our session idle
    // after a busy — the same signal that drives the TUI progress bar.
    const deadline = Date.now() + commandTimeout
    let seenBusy = false

    this.logFn("Waiting for SSE events...")
    try {
      for await (const raw of sseResult.stream) {
        // Emit every raw event to the external callback for consumers
        // like token-capture that need the full event stream.
        this.onEvent?.(raw)

        if (Date.now() > deadline) {
          return { success: false, reason: `Timeout after ${commandTimeout / 1000}s` }
        }

        if (this.answerer === "plugin") {
          const expired = await this.expireQuestions(transport)
          if (expired) return { success: false, reason: expired }
        }

        const evt = transport.normalizeEvent(raw)
        if (!evt) continue

        // Subagents ask too, and nothing else would answer them
        if (this.answerer === "plugin" && evt.kind === "permission-asked") {
          await this.rejectPermission(transport, evt)
          continue
        }

        // A delegated child (a subagent, or a session a plugin such as
        // uf_delegate_command starts with a parent) asks through the same
        // question tool. The server is this run's own, so every session on
        // it belongs to the run: answer the child's questions with the same
        // script, as an auto-answer plugin does in unattended runs.
        // Without this a child's question waits until its parent gives up.
        if (
          this.answerer === "scripted" &&
          evt.kind === "question-asked" &&
          evt.ask.sessionID &&
          evt.ask.sessionID !== sessionID
        ) {
          const result = await this.handleQuestion(transport, evt.ask, answerCtx)
          if (result?.action === "bail") {
            return { success: false, reason: result.reason }
          }
          continue
        }

        // Filter to our session
        if (evt.sessionID && evt.sessionID !== sessionID) continue

        switch (evt.kind) {
          case "busy": {
            if (!seenBusy) this.logFn("Session busy — processing")
            seenBusy = true
            break
          }

          case "idle": {
            if (seenBusy) {
              this.logFn("Session idle — command complete")
              return { success: true }
            }
            // Haven't seen busy yet — might be a stale idle, keep waiting
            break
          }

          case "retry": {
            seenBusy = true
            this.logFn(`Session retrying: ${evt.message}`)
            break
          }

          case "session-error": {
            // A provider/runtime error ends the turn with an idle status
            // that would otherwise read as a successful completion
            this.logFn(`Session error: ${evt.name}: ${evt.message}`)
            return { success: false, reason: `session error: ${evt.message}` }
          }

          case "question-asked": {
            seenBusy = true
            if (this.answerer === "plugin") {
              this.recordQuestion(evt.ask)
              break
            }
            const result = await this.handleQuestion(transport, evt.ask, answerCtx)
            if (result?.action === "bail") {
              return { success: false, reason: result.reason }
            }
            break
          }

          case "permission-asked": {
            seenBusy = true
            await this.handlePermission(transport, evt)
            break
          }

          case "question-resolved": {
            this.resolveQuestion(evt)
            break
          }
        }
      }
    } finally {
      // SSE stream cleanup — the for-await loop handles this
    }

    return { success: false, reason: "SSE stream ended unexpectedly" }
  }

  // ── Plugin-answered mode ───────────────────────────────────

  private recordQuestion(ask: AskContext): void {
    const questions = ask.questions
    this.interactions.questions.push({
      requestID: ask.requestID,
      sessionID: ask.sessionID,
      questions,
      status: "pending",
      answers: null,
      askedAt: Date.now(),
    })
    const first = questions[0]
    this.logFn(`Question: [${first?.header ?? ""}] ${(first?.question ?? "").slice(0, 200)}`)
    if (first?.options.length) this.logFn(`  Options: ${first.options.join(", ")}`)
  }

  private resolveQuestion(evt: Extract<DriverEvent, { kind: "question-resolved" }>): void {
    const record = this.interactions.questions.find((q) => q.requestID === evt.requestID)
    if (!record) return
    record.status = evt.status
    record.answers = evt.answers ?? null
    this.logFn(`Question ${record.status}: ${JSON.stringify(record.answers)}`)
  }

  /** Reject questions the plugin left to a human; none is coming. */
  private async expireQuestions(transport: DriverTransport): Promise<string | null> {
    const now = Date.now()
    for (const record of this.interactions.questions) {
      if (record.status !== "pending" || now - record.askedAt < this.questionTimeoutMs) continue
      record.status = "unanswered"
      await transport.questionReject(record.sessionID, record.requestID).catch(() => undefined)
      return `Question unanswered after ${this.questionTimeoutMs / 1000}s: ${record.questions[0]?.header ?? ""}`
    }
    return null
  }

  private async rejectPermission(
    transport: DriverTransport,
    evt: Extract<DriverEvent, { kind: "permission-asked" }>,
  ): Promise<void> {
    const permission = evt.permission
    const patterns = evt.patterns
    this.interactions.permissionAsks.push({ sessionID: evt.sessionID, permission, patterns })
    this.logFn(`Permission ask rejected: ${permission} (${patterns.join(", ")})`)
    if (evt.requestID) await transport.permissionReply(evt.sessionID, evt.requestID, "reject")
  }

  // ── Question handling ──────────────────────────────────────

  private async handleQuestion(
    transport: DriverTransport,
    ask: AskContext,
    answerCtx: AnswerContext,
  ): Promise<AnswerResult | null> {
    if (!ask.requestID) return null

    // Get the question text
    const firstQuestion = ask.questions[0]
    const questionText = firstQuestion?.question ?? ""
    const header = firstQuestion?.header ?? ""
    const options = firstQuestion?.options ?? []

    const optionLabels = options.join(", ")
    this.logFn(`Question: [${header}] ${questionText.slice(0, 200)}`)
    if (optionLabels) this.logFn(`  Options: ${optionLabels}`)

    // Find the answer — match against both header and question text
    const matchText = header ? `${header}: ${questionText}` : questionText
    const result = findAnswer(matchText, answerCtx, this.answerPatterns)

    if (result.action === "bail") {
      this.logFn(`Bailing: ${result.reason}`)
      await transport.questionReject(ask.sessionID, ask.requestID)
      return result
    }

    if (result.action === "done") {
      // Pick "Done" or "Recommended" or first option
      const doneLabel = options.find((label) => /\bdone\b/i.test(label))
      const recommendedLabel = options.find((label) => /recommended/i.test(label))
      const terminalLabel = doneLabel ?? recommendedLabel ?? options[0] ?? "Done for now"
      this.logFn(`Phase done: selecting "${terminalLabel}" — ${result.reason}`)
      await transport.questionReply(ask.sessionID, ask.requestID, [[terminalLabel]])
      return result
    }

    // Reply with the matched answer
    this.logFn(`Answering: ${JSON.stringify(result.labels)}`)
    await transport.questionReply(ask.sessionID, ask.requestID, result.labels)
    return result
  }

  // ── Permission handling ────────────────────────────────────

  private async handlePermission(
    transport: DriverTransport,
    evt: Extract<DriverEvent, { kind: "permission-asked" }>,
  ): Promise<void> {
    if (!evt.requestID) return

    this.logFn(`Permission: auto-approving ${evt.permission} (${evt.patterns.join(", ")})`)
    await transport.permissionReply(evt.sessionID, evt.requestID, "once")
  }

  // ── Trajectory ─────────────────────────────────────────────

  /**
   * Read the persisted tool calls and assistant text for a session
   * and all of its descendant sessions. Call after runCommand returns
   * and before stop().
   */
  async getTrajectory(sessionID: string): Promise<Trajectory> {
    return collectTrajectory(this.transport(), sessionID)
  }

  /** Agents as the running server resolved them (config plus overrides). */
  async listAgents(): Promise<Array<{ name: string; [key: string]: unknown }>> {
    return this.transport().listAgents()
  }

  // ── Helpers ────────────────────────────────────────────────

  private requireClient(): OpencodeClient {
    if (!this.client) {
      throw new Error("Driver not started — call start() first")
    }
    return this.client
  }

  /**
   * The active transport. v2 sets its own (`transportImpl`); v1
   * derives one lazily from the SDK client, so a client injected
   * without start() (as tests do) keeps working.
   */
  private transport(): DriverTransport {
    return this.transportImpl ?? v1Transport(this.requireClient())
  }
}

// ── Utilities ────────────────────────────────────────────────

const STOP_POLL_MS = 200
const STOP_RESIGNAL_MS = 3_000

/** How long the version probe waits for `opencode --version`; a hung binary must not hang a run. */
const VERSION_PROBE_TIMEOUT_MS = 10_000

/**
 * Runs the version probe synchronously with a bounded wait, so an
 * unresponsive binary fails closed instead of hanging a run.
 */
export const probeRunner: Runner = (cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf-8", timeout: VERSION_PROBE_TIMEOUT_MS })
  return { status: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "", error: r.error }
}

/** Whether something accepts TCP connections at host:port. */
export function isListening(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host, port })
    socket.setTimeout(1_000)
    socket.once("connect", () => {
      socket.destroy()
      resolve(true)
    })
    socket.once("timeout", () => {
      socket.destroy()
      resolve(true)
    })
    socket.once("error", () => resolve(false))
  })
}

/**
 * The inline opencode config to start a server with: the parsed
 * OPENCODE_CONFIG_CONTENT a profile set, or undefined when none is set.
 *
 * @throws When the variable holds something other than a JSON object.
 */
export function inlineConfig(raw: string | undefined): Record<string, unknown> | undefined {
  if (raw === undefined || raw === "") return undefined
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch (err) {
    throw new Error(
      `OPENCODE_CONFIG_CONTENT is not valid JSON: ${err instanceof Error ? err.message : String(err)}`,
    )
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("OPENCODE_CONFIG_CONTENT must hold a JSON object")
  }
  return value as Record<string, unknown>
}

/** Sleep for the given number of milliseconds. */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Human-readable log line with HH:MM:SS timestamp prefix.
 * Default log format for interactive / local dev usage.
 */
export function logHuman(msg: string): void {
  const ts = new Date().toISOString().slice(11, 19)
  console.log(`[${ts}] ${msg}`)
}

/**
 * Structured JSON log line for machine consumption.
 * Emits { ts, msg } on a single line for easy parsing.
 */
export function logJson(msg: string): void {
  console.log(JSON.stringify({ ts: new Date().toISOString(), msg }))
}

/**
 * Default log function — human-readable format.
 * Exported for backward compatibility with callers that
 * import `log` directly.
 */
export const log = logHuman
