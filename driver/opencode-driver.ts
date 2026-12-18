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
import { connect } from "node:net"
import type { AnswerContext, AnswerPattern, AnswerResult } from "./answers.js"
import { findAnswer } from "./answers.js"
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
}

/** Server handle the factory returns; close() must stop the server. */
export interface DriverServerHandle {
  url: string
  close: () => void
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
 * Default server factory: launches a real OpenCode server through the SDK.
 * The SDK sets the server's OPENCODE_CONFIG_CONTENT to the config option
 * (default {}), replacing whatever the environment held, so a profile's
 * config_override must travel here to take effect.
 */
const defaultServerFactory = async (
  options: DriverServerOptions,
): Promise<DriverServerHandle> =>
  createOpencodeServer({
    hostname: options.hostname,
    port: options.port,
    timeout: options.timeout,
    // Profile overrides are validated as JSON objects, but their keys are
    // free-form and the SDK's closed Config type cannot express that. This
    // is the single documented cast at the adapter boundary.
    config: options.config as SdkServerConfig,
  })

// ── Driver class ─────────────────────────────────────────────

export class OpencodeDriver {
  private server: DriverServerHandle | null = null
  private client: OpencodeClient | null = null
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
        // here and only here.
        config: inlineConfig(process.env.OPENCODE_CONFIG_CONTENT),
      }),
    )
    this.logFn(`Server listening at ${this.server.url}`)

    this.client = createOpencodeClient({
      baseUrl: this.server.url,
      directory: this.projectDir,
    })

    // Verify health
    const health = await this.client.global.health()
    if (!health.data) {
      throw new Error("Server health check failed")
    }
    this.logFn("Server healthy")

    // Record what the config declares, so a run states its own environment.
    // Declared is not loaded: requiredTools is what proves a plugin is live.
    const config = await this.client.config.get()
    const plugins = (config.data as any)?.plugin ?? []
    this.logFn(`Plugins: ${plugins.map((p: unknown) => (Array.isArray(p) ? p[0] : p)).join(", ") || "none"}`)

    const required = this.requiredTools
    if (required.length > 0) {
      const ids = (await this.client.tool.ids()).data ?? []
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
    this.logFn("Stopping OpenCode server...")
    const { hostname, port } = new URL(server.url)
    const deadline = Date.now() + this.stopTimeoutMs
    let next = 0
    while (await isListening(hostname, Number(port))) {
      if (Date.now() >= deadline) {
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
    const c = this.requireClient()
    const scripted = this.answerer === "scripted"
    const res = await c.session.create({
      title,
      ...(scripted ? { permission: ALLOW_ALL_PERMISSIONS } : {}),
    })
    if (!res.data) {
      throw new Error(`Failed to create session: ${JSON.stringify(res.error)}`)
    }
    const id = (res.data as any).id as string
    this.logFn(`Created session ${id} — "${title}" (${scripted ? "all permissions allowed" : "configured permissions"})`)
    return id
  }

  // ── Command execution via SSE events ───────────────────────

  /**
   * Send a slash command and wait for completion using the SSE
   * event stream — the same signal that drives the TUI progress bar.
   *
   * The event stream emits:
   *   session.status { type: "busy" }  → command is running
   *   session.status { type: "idle" }  → command finished
   *   question.asked / question.v2.asked → needs answer
   *   permission.asked → needs approval
   *
   * We subscribe to the /event stream and filter by sessionID.
   */
  async runCommand(
    sessionID: string,
    command: string,
    args: string,
    answerCtx: AnswerContext,
    commandTimeout = 15 * 60_000,
    model?: string,
  ): Promise<CommandResult> {
    const c = this.requireClient()

    this.logFn(`Sending /${command} ${args.slice(0, 80)}...${model ? ` (model: ${model})` : ""}`)

    // Subscribe to SSE events — must create a new subscription per
    // command because the async generator is consumed and exhausted
    // when we break out of the for-await loop.
    const sseResult = await c.event.subscribe()

    // Fire the command without awaiting — session.command() blocks
    // until the agent finishes, but we want to process SSE events
    // concurrently. The SSE stream tells us when it's done.
    c.session.command({
      sessionID,
      command,
      arguments: args,
      // Without an explicit model the session runs on opencode's
      // configured default, not the model the run is fingerprinted with
      ...(model ? { model } : {}),
      ...(this.agent ? { agent: this.agent } : {}),
    }).catch((err: unknown) => {
      this.logFn(`Command error (non-fatal): ${err}`)
    })

    // Process events until we see session.status { type: "idle" }
    // for our session, which means the command completed.
    // This is the same signal that drives the TUI progress bar.
    const deadline = Date.now() + commandTimeout
    let seenBusy = false

    this.logFn("Waiting for SSE events...")
    try {
      for await (const event of sseResult.stream) {
        // Emit every event to the external callback for consumers
        // like token-capture that need the full event stream.
        this.onEvent?.(event)

        if (Date.now() > deadline) {
          return { success: false, reason: `Timeout after ${commandTimeout / 1000}s` }
        }

        if (this.answerer === "plugin") {
          const expired = await this.expireQuestions(c)
          if (expired) return { success: false, reason: expired }
        }

        // Events have shape: { id, type, properties: { sessionID?, ... } }
        const evt = event as any
        const evtType = evt?.type as string | undefined
        const props = evt?.properties ?? {}

        // Skip heartbeats and non-session events
        if (!evtType || evtType === "server.heartbeat" || evtType === "server.connected") continue

        // Subagents ask too, and nothing else would answer them
        if (this.answerer === "plugin" && (evtType === "permission.asked" || evtType === "permission.v2.asked")) {
          await this.rejectPermission(c, props)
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
          (evtType === "question.asked" || evtType === "question.v2.asked") &&
          props.sessionID &&
          props.sessionID !== sessionID
        ) {
          const result = await this.handleQuestion(c, props, answerCtx)
          if (result?.action === "bail") {
            return { success: false, reason: result.reason }
          }
          continue
        }

        // Filter to our session
        if (props.sessionID && props.sessionID !== sessionID) continue

        switch (evtType) {
          case "session.status": {
            const statusType = props.status?.type
            if (statusType === "busy") {
              if (!seenBusy) this.logFn("Session busy — processing")
              seenBusy = true
            } else if (statusType === "idle") {
              if (seenBusy) {
                this.logFn("Session idle — command complete")
                return { success: true }
              }
              // Haven't seen busy yet — might be a stale idle, keep waiting
            } else if (statusType === "retry") {
              seenBusy = true
              this.logFn(`Session retrying: ${props.status?.message ?? ""}`)
            }
            break
          }

          case "session.idle": {
            if (seenBusy) {
              this.logFn("Session idle (dedicated event) — command complete")
              return { success: true }
            }
            break
          }

          case "session.error": {
            // A provider/runtime error ends the turn with an idle status
            // that would otherwise read as a successful completion
            const err = props.error ?? {}
            const message = err.data?.message ?? err.message ?? err.name ?? "unknown error"
            this.logFn(`Session error: ${err.name ?? "Error"}: ${message}`)
            return { success: false, reason: `session error: ${message}` }
          }

          case "question.asked":
          case "question.v2.asked": {
            seenBusy = true
            if (this.answerer === "plugin") {
              this.recordQuestion(props)
              break
            }
            const result = await this.handleQuestion(c, props, answerCtx)
            if (result?.action === "bail") {
              return { success: false, reason: result.reason }
            }
            break
          }

          case "permission.asked":
          case "permission.v2.asked": {
            seenBusy = true
            await this.handlePermission(c, props)
            break
          }

          case "question.replied":
          case "question.v2.replied":
          case "question.rejected":
          case "question.v2.rejected": {
            this.resolveQuestion(evtType, props)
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

  private recordQuestion(props: any): void {
    const questions = (props.questions ?? []).map((q: any) => ({
      header: String(q?.header ?? ""),
      question: String(q?.question ?? ""),
      options: (q?.options ?? []).map((o: any) => String(o?.label ?? "")),
    }))
    this.interactions.questions.push({
      requestID: String(props.id ?? ""),
      sessionID: String(props.sessionID ?? ""),
      questions,
      status: "pending",
      answers: null,
      askedAt: Date.now(),
    })
    const first = questions[0]
    this.logFn(`Question: [${first?.header ?? ""}] ${(first?.question ?? "").slice(0, 200)}`)
    if (first?.options.length) this.logFn(`  Options: ${first.options.join(", ")}`)
  }

  private resolveQuestion(evtType: string, props: any): void {
    const record = this.interactions.questions.find((q) => q.requestID === props.requestID)
    if (!record) return
    record.status = evtType.endsWith("replied") ? "answered" : "rejected"
    record.answers = props.answers ?? null
    this.logFn(`Question ${record.status}: ${JSON.stringify(record.answers)}`)
  }

  /** Reject questions the plugin left to a human; none is coming. */
  private async expireQuestions(c: OpencodeClient): Promise<string | null> {
    const now = Date.now()
    for (const record of this.interactions.questions) {
      if (record.status !== "pending" || now - record.askedAt < this.questionTimeoutMs) continue
      record.status = "unanswered"
      await c.question.reject({ requestID: record.requestID }).catch(() => undefined)
      return `Question unanswered after ${this.questionTimeoutMs / 1000}s: ${record.questions[0]?.header ?? ""}`
    }
    return null
  }

  private async rejectPermission(c: OpencodeClient, props: any): Promise<void> {
    const permission = String(props.permission ?? "unknown")
    const patterns: string[] = props.patterns ?? []
    this.interactions.permissionAsks.push({ sessionID: String(props.sessionID ?? ""), permission, patterns })
    this.logFn(`Permission ask rejected: ${permission} (${patterns.join(", ")})`)
    if (props.id) await c.permission.reply({ requestID: props.id, reply: "reject" })
  }

  // ── Question handling ──────────────────────────────────────

  private async handleQuestion(
    c: OpencodeClient,
    props: any,
    answerCtx: AnswerContext,
  ): Promise<AnswerResult | null> {
    const requestID = props.id
    if (!requestID) return null

    // Get the question text
    const questions = props.questions ?? []
    const firstQuestion = questions[0]
    const questionText = firstQuestion?.question ?? ""
    const header = firstQuestion?.header ?? ""
    const options = firstQuestion?.options ?? []

    const optionLabels = options.map((o: any) => o.label).join(", ")
    this.logFn(`Question: [${header}] ${questionText.slice(0, 200)}`)
    if (optionLabels) this.logFn(`  Options: ${optionLabels}`)

    // Find the answer — match against both header and question text
    const matchText = header ? `${header}: ${questionText}` : questionText
    const result = findAnswer(matchText, answerCtx, this.answerPatterns)

    if (result.action === "bail") {
      this.logFn(`Bailing: ${result.reason}`)
      await c.question.reject({ requestID })
      return result
    }

    if (result.action === "done") {
      // Pick "Done" or "Recommended" or first option
      const doneLabel = options.find(
        (o: any) => /\bdone\b/i.test(o.label),
      )?.label
      const recommendedLabel = options.find(
        (o: any) => /recommended/i.test(o.label),
      )?.label
      const terminalLabel = doneLabel ?? recommendedLabel ?? options[0]?.label ?? "Done for now"
      this.logFn(`Phase done: selecting "${terminalLabel}" — ${result.reason}`)
      await c.question.reply({
        requestID,
        answers: [[terminalLabel]],
      })
      return result
    }

    // Reply with the matched answer
    this.logFn(`Answering: ${JSON.stringify(result.labels)}`)
    await c.question.reply({
      requestID,
      answers: result.labels,
    })
    return result
  }

  // ── Permission handling ────────────────────────────────────

  private async handlePermission(
    c: OpencodeClient,
    props: any,
  ): Promise<void> {
    const requestID = props.id
    if (!requestID) return

    const permission = props.permission ?? "unknown"
    const patterns = props.patterns ?? []
    this.logFn(`Permission: auto-approving ${permission} (${patterns.join(", ")})`)
    await c.permission.reply({
      requestID,
      reply: "once",
    })
  }

  // ── Trajectory ─────────────────────────────────────────────

  /**
   * Read the persisted tool calls and assistant text for a session
   * and all of its descendant sessions. Call after runCommand returns
   * and before stop().
   */
  async getTrajectory(sessionID: string): Promise<Trajectory> {
    return collectTrajectory(this.requireClient(), sessionID)
  }

  /** Agents as the running server resolved them (config plus overrides). */
  async listAgents(): Promise<Array<{ name: string; [key: string]: unknown }>> {
    const res = await this.requireClient().app.agents()
    return (res.data ?? []) as Array<{ name: string; [key: string]: unknown }>
  }

  // ── Helpers ────────────────────────────────────────────────

  private requireClient(): OpencodeClient {
    if (!this.client) {
      throw new Error("Driver not started — call start() first")
    }
    return this.client
  }
}

// ── Utilities ────────────────────────────────────────────────

const STOP_POLL_MS = 200
const STOP_RESIGNAL_MS = 3_000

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
