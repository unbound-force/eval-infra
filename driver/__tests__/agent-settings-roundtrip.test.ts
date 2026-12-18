/**
 * FR-009 contract test: the agent-settings producer in executeFixture's
 * finally block (agentSettings(recordAgents, listAgents(), trajectory))
 * round-trips a stubbed driver's resolved settings into run.json, and a
 * recording failure never fails the run (best-effort contract).
 *
 * The stub driver replaces the networked OpencodeDriver through the
 * executeFixture driverFactory seam, so this exercises the production
 * code path — including the run-record write — without a server.
 */
import { expect, test } from "bun:test"
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, join } from "node:path"

import type { ServerAgent } from "../profiles.ts"
import {
  OpencodeDriver,
  type CommandResult,
  type DriverOptions,
} from "../opencode-driver.ts"
import { repDir } from "../runs.ts"
import type { PreinstallOptions } from "../plugin-deps.ts"
import { executeFixture } from "../run-eval.ts"
import { initDb } from "../store.ts"
import {
  extractTrajectory,
  type SessionMessages,
  type Trajectory,
} from "../trajectory.ts"

/**
 * These tests drive the production executeFixture path, sandboxing its
 * best-effort plugin-dependency pre-install (preinstallPluginDeps)
 * through the threaded {env, home, run} seam: OpenCode config dirs
 * resolve inside a throwaway mkdtemp and the runner returns canned
 * results, so no test spawns a subprocess or writes machine-global
 * state. Before that seam the tests paid real `opencode --version` /
 * `npm install` latency — one CI run's failed npm attempt pushed a
 * test to 5784.63ms, past bun's 5000ms per-test default. The 30s
 * timeout is kept as defense-in-depth, not as the isolation.
 */
const ROUNDTRIP_TIMEOUT_MS = 30_000

/** Sandboxed pre-install options: all config dirs land in a temp home; the runner spawns nothing. */
function sandboxedPreinstall(): Pick<PreinstallOptions, "env" | "home" | "run"> {
  const home = mkdtempSync(join(tmpdir(), "eval-agent-settings-home-"))
  return {
    env: { XDG_CONFIG_HOME: join(home, ".config"), OPENCODE_DISABLE_PROJECT_CONFIG: "1" },
    home,
    run: () => ({ status: 0, stdout: "1.0.0\n", stderr: "" }),
  }
}

// ── Stub fixtures ────────────────────────────────────────────

function msg(agent: string) {
  return {
    info: {
      role: "assistant",
      agent,
      providerID: "enmaas",
      modelID: "glm-5",
      cost: 0,
      tokens: { input: 10, output: 5, reasoning: 0, cache: { read: 0, write: 0 } },
    },
    parts: [{ type: "text", text: "stub message" }],
  }
}

const stubSessions: SessionMessages[] = [
  { sessionID: "sess-stub", depth: 0, messages: [msg("build")] },
  { sessionID: "sess-child", depth: 1, messages: [msg("divisor-guard")] },
]

const stubAgents: ServerAgent[] = [
  {
    name: "divisor-guard",
    mode: "subagent",
    temperature: 0.7,
    topP: 0.9,
    steps: 50,
    variant: "default",
    model: { providerID: "enmaas", modelID: "glm-5" },
    prompt: "You are the guard persona.",
  },
  {
    name: "build",
    mode: "subagent",
    temperature: 0.2,
    topP: 0.95,
    steps: 50,
    model: { providerID: "enmaas", modelID: "glm-5" },
    prompt: "You are the build agent.",
  },
]

/** Driver double: same surface as OpencodeDriver, no server. */
class StubDriver extends OpencodeDriver {
  private readonly stubTrajectory: Trajectory
  private readonly stubAgents: ServerAgent[]
  private readonly failListing: boolean

  constructor(
    opts: DriverOptions,
    stub: {
      trajectory: Trajectory
      agents: ServerAgent[]
      failListing?: boolean
    },
  ) {
    super(opts)
    this.stubTrajectory = stub.trajectory
    this.stubAgents = stub.agents
    this.failListing = stub.failListing ?? false
  }

  async start(): Promise<void> {}
  async stop(): Promise<void> {}
  async createSession(_title: string): Promise<string> {
    return "sess-stub"
  }
  async runCommand(..._args: unknown[]): Promise<CommandResult> {
    return { success: true }
  }
  async getTrajectory(_sessionID: string): Promise<Trajectory> {
    return this.stubTrajectory
  }
  async listAgents(): Promise<Array<{ name: string; [key: string]: unknown }>> {
    if (this.failListing) throw new Error("stub: listAgents failed")
    return this.stubAgents
  }
}

function makeFixture(): string {
  const dir = mkdtempSync(join(tmpdir(), "eval-agent-settings-"))
  writeFileSync(
    join(dir, "task.yaml"),
    [
      "task_id: agent-settings-roundtrip",
      'task_version: "1"',
      "description: Stub fixture exercising the FR-009 agent-settings producer",
      "exec_mode: opencode",
      "command: uf.review-pr 42",
      "timeout_seconds: 60",
      "",
    ].join("\n"),
  )
  writeFileSync(join(dir, "prompt.md"), "Run the review.\n")
  return dir
}

function runArgs(fixtureDir: string, output: string) {
  return {
    fixtures: fixtureDir,
    baseline: "",
    model: "stub/model",
    profile: "baseline",
    profiles: [],
    repo: "unbound-force/eval-infra",
    gitSha: "deadbeef",
    gitBranch: "test",
    output,
    timeout: 60,
    exportBaseline: false,
    dryRun: false,
    epsilon: 0.1,
    tolerance: 0.05,
    answerer: "scripted" as const,
    agent: "",
    only: "",
    requireTools: [],
    reps: 1,
    repIndex: 1,
    profilesDir: "",
    port: 4096,
  }
}

// ── Tests ────────────────────────────────────────────────────

test("FR-009: agent_settings round-trips stubbed agents and sessions into run.json", async () => {
  const fixtureDir = makeFixture()
  const outDir = mkdtempSync(join(tmpdir(), "eval-agent-settings-out-"))
  const db = initDb(":memory:")
  const trajectory = extractTrajectory(stubSessions)

  const outcome = await executeFixture(
    fixtureDir,
    runArgs(fixtureDir, outDir),
    db,
    undefined,
    1,
    /^divisor-/,
    null,
    (opts) => new StubDriver(opts, { trajectory, agents: stubAgents }),
    sandboxedPreinstall(),
  )
  db.close()

  expect(outcome.run.exit_status).toBe("success")

  const dir = repDir(outDir, "baseline", basename(fixtureDir), 1)
  const record = JSON.parse(
    readFileSync(join(dir, "run.json"), "utf8"),
  ) as {
    exit_status: string
    agent_settings?: {
      agents: Record<
        string,
        {
          mode?: string
          temperature?: number
          top_p?: number
          model?: string
          variant?: string
          steps?: number
          prompt_sha256?: string
        }
      >
      sessions: Array<{
        session_id: string
        agent: string
        depth: number
        model: string
      }>
    }
  }

  expect(record.exit_status).toBe("success")
  expect(record.agent_settings).toBeDefined()
  const settings = record.agent_settings!

  // Only agents matching the record_agents regex are recorded.
  expect(Object.keys(settings.agents)).toEqual(["divisor-guard"])
  expect(settings.agents["divisor-guard"]).toMatchObject({
    mode: "subagent",
    temperature: 0.7,
    top_p: 0.9,
    model: "enmaas/glm-5",
    variant: "default",
    steps: 50,
  })
  expect(settings.agents["divisor-guard"].prompt_sha256).toMatch(/^[0-9a-f]{64}$/)

  // Sessions of matching agents carry their identity and depth.
  expect(settings.sessions).toContainEqual({
    session_id: "sess-child",
    agent: "divisor-guard",
    depth: 1,
    model: "enmaas/glm-5",
  })
}, ROUNDTRIP_TIMEOUT_MS)

test("FR-009: a recording failure never fails the run (best-effort contract)", async () => {
  const fixtureDir = makeFixture()
  const outDir = mkdtempSync(join(tmpdir(), "eval-agent-settings-out-"))
  const db = initDb(":memory:")
  const trajectory = extractTrajectory(stubSessions)

  const outcome = await executeFixture(
    fixtureDir,
    runArgs(fixtureDir, outDir),
    db,
    undefined,
    1,
    /^divisor-/,
    null,
    (opts) =>
      new StubDriver(opts, {
        trajectory,
        agents: stubAgents,
        failListing: true,
      }),
    sandboxedPreinstall(),
  )
  db.close()

  expect(outcome.run.exit_status).toBe("success")

  const dir = repDir(outDir, "baseline", basename(fixtureDir), 1)
  const record = JSON.parse(
    readFileSync(join(dir, "run.json"), "utf8"),
  ) as { exit_status: string; agent_settings?: unknown }

  expect(record.exit_status).toBe("success")
  expect(record.agent_settings).toBeUndefined()
}, ROUNDTRIP_TIMEOUT_MS)

test("FR-009: profile_path round-trips into run.json; a null record_agents records nothing", async () => {
  const fixtureDir = makeFixture()
  const outDir = mkdtempSync(join(tmpdir(), "eval-agent-settings-out-"))
  const db = initDb(":memory:")
  const trajectory = extractTrajectory(stubSessions)

  const outcome = await executeFixture(
    fixtureDir,
    runArgs(fixtureDir, outDir),
    db,
    undefined,
    1,
    null,
    "/profiles/reviewers-t07.json",
    (opts) => new StubDriver(opts, { trajectory, agents: stubAgents }),
    sandboxedPreinstall(),
  )
  db.close()

  expect(outcome.run.exit_status).toBe("success")

  const dir = repDir(outDir, "baseline", basename(fixtureDir), 1)
  const record = JSON.parse(
    readFileSync(join(dir, "run.json"), "utf8"),
  ) as { exit_status: string; profile_path?: string | null; agent_settings?: unknown }

  expect(record.profile_path).toBe("/profiles/reviewers-t07.json")
  expect(record.agent_settings).toBeUndefined()
}, ROUNDTRIP_TIMEOUT_MS)

test("US3: presence probes are read from the workdir before cleanup and stored in run.json", async () => {
  const fixtureDir = makeFixture()
  writeFileSync(join(fixtureDir, "task.yaml"), readFileSync(join(fixtureDir, "task.yaml"), "utf8") + "setup: setup.sh\n")
  // The fix loop "fixed" A (its marker is gone) and left B in the code.
  writeFileSync(join(fixtureDir, "setup.sh"), 'git -C "$EVAL_WORKDIR" init -q && printf "kept B\\n" > "$EVAL_WORKDIR/lookup.go"\n')
  const defect = (id: string, marker: string) => [
    `  - id: ${id}`, "    summary: s", "    requirement: none", "    class: missing-implementation",
    "    expected_severity: HIGH", "    origin: invented", "    file: 'lookup\\.go$'", "    all: ['x']",
    `    present: { file: lookup.go, pattern: '${marker}' }`,
  ]
  writeFileSync(join(fixtureDir, "answer-key.yaml"), [
    'version: "1.0.0"', "scenario: probe-roundtrip", "kind: seeded", "defects:",
    ...defect("A", "kept A"), ...defect("B", "kept B"), "",
  ].join("\n"))
  const outDir = mkdtempSync(join(tmpdir(), "eval-probes-out-"))
  const db = initDb(":memory:")

  const outcome = await executeFixture(
    fixtureDir, runArgs(fixtureDir, outDir), db, undefined, 1, null, null,
    (opts) => new StubDriver(opts, { trajectory: extractTrajectory(stubSessions), agents: stubAgents }),
    sandboxedPreinstall(),
  )
  db.close()

  expect(outcome.run.exit_status).toBe("success")
  const record = JSON.parse(readFileSync(join(repDir(outDir, "baseline", basename(fixtureDir), 1), "run.json"), "utf8")) as { probes?: Record<string, boolean> }
  expect(record.probes).toEqual({ A: false, B: true })
}, ROUNDTRIP_TIMEOUT_MS)

test("--port reaches the driver, so two evals can run on one machine", async () => {
  const fixtureDir = makeFixture()
  const outDir = mkdtempSync(join(tmpdir(), "eval-agent-settings-out-"))
  const db = initDb(":memory:")
  const trajectory = extractTrajectory(stubSessions)
  let seenPort: number | undefined

  await executeFixture(
    fixtureDir,
    { ...runArgs(fixtureDir, outDir), port: 4123 },
    db,
    undefined,
    1,
    null,
    null,
    (opts) => {
      seenPort = opts.port
      return new StubDriver(opts, { trajectory, agents: stubAgents })
    },
    sandboxedPreinstall(),
  )
  db.close()

  expect(seenPort).toBe(4123)
}, ROUNDTRIP_TIMEOUT_MS)

test("a fixture's answers.yaml reaches the driver ahead of the base patterns", async () => {
  const fixtureDir = makeFixture()
  writeFileSync(join(fixtureDir, "answers.yaml"), '- match: "commit"\n  action: reply\n  labels: [["Approve and commit"]]\n')
  const outDir = mkdtempSync(join(tmpdir(), "eval-agent-settings-out-"))
  const db = initDb(":memory:")
  const trajectory = extractTrajectory(stubSessions)
  let seen: DriverOptions["answerPatterns"]

  await executeFixture(
    fixtureDir,
    runArgs(fixtureDir, outDir),
    db,
    undefined,
    1,
    null,
    null,
    (opts) => {
      seen = opts.answerPatterns
      return new StubDriver(opts, { trajectory, agents: stubAgents })
    },
    sandboxedPreinstall(),
  )
  db.close()

  expect(seen?.[0]?.answer("Approve this commit?", { vars: {} })).toEqual({ action: "reply", labels: [["Approve and commit"]] })
  expect(seen?.length).toBeGreaterThan(1)
}, ROUNDTRIP_TIMEOUT_MS)
