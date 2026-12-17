/**
 * Per-run measures for the uf-pipeline evals (eval-infra#135, #136, #137),
 * read from a driver output directory: OUT/<profile>/<fixture>/rep<K>/run.json
 * and the trajectory each one points to.
 *
 *   bun .eval/uf-pipeline/metrics.ts OUT
 *
 * Prints a markdown table and writes OUT/pipeline-metrics.json.
 *
 * Measures:
 *   delegations      uf_delegate_command calls in the root session
 *   storm aborts     of those, the ones that ended as a compaction storm
 *                    (context_thrash, timeout kind "storm")
 *   re-delegations   delegations after the first
 *   limit timeouts   delegations that ended on a limit (wall clock, idle
 *                    or budget), not counting storms
 *   root CI polls    CI checks the root session ran itself after a
 *                    delegation: `gh pr checks` in its bash calls, or
 *                    uf_finale_ci_poll called at depth 0
 *   compactions      per delegated child session (depth 1, without uf's
 *                    model-matrix classifier sessions), in order
 *   spec reviews     spec-review dispatches anywhere in the session tree
 *   questions        questions the run asked (answered or not)
 *   tokens           input + output + reasoning + cache read, every session
 *   root tokens      the same, root session only
 */

import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"

interface ToolCall {
  depth: number
  tool: string
  input?: Record<string, unknown>
  output: string
  metadata: unknown
}

interface Session {
  sessionID: string
  depth: number
  agent: string
  compactions?: number
  input_tokens: number
  output_tokens: number
  reasoning_tokens: number
  cache_read_tokens: number
}

interface TrajectoryFile {
  toolCalls: ToolCall[]
  sessions: Session[]
  usage: { cost_usd: number }
  interactions?: { questions: Array<{ status: string; questions: Array<{ header?: string; question?: string }> }> }
}

interface RunRecord {
  variant: string
  scenario: string
  rep: number
  exit_status: string
  duration_s: number
  trajectory: string | null
  assertions: Array<{ label: string; passed: boolean }> | null
}

/** One row of the report. */
export interface PipelineMetrics {
  scenario: string
  variant: string
  rep: number
  exit_status: string
  assertions: string
  delegations: number
  storm_aborts: number
  re_delegations: number
  limit_timeouts: number
  root_ci_polls: number
  child_compactions: number[]
  spec_review_dispatches: number
  questions: number
  questions_text: string[]
  tokens: number
  root_tokens: number
  cost_usd: number
  duration_min: number
}

/** uf's model-matrix classifier: a short child session, not delegated work. */
const CLASSIFIER_AGENT = "model-matrix-classifier"
const STORM = /context_thrash|"kind"\s*:\s*"storm"/
/** A delegation that ended on a limit other than a storm (uf's isLimitKind). */
const LIMIT_TIMEOUT = /"kind"\s*:\s*"(wall_clock|idle|budget)"/
/** A CI check run by hand. */
const CI_CHECK = /\bgh\s+pr\s+checks\b/
/** Tools that start a spec-review round (the review council in spec mode). */
const SPEC_REVIEW_TOOLS = new Set(["dispatch_review_runs"])

function callText(c: ToolCall): string {
  return c.metadata == null ? c.output : `${c.output}\n${JSON.stringify(c.metadata)}`
}

function sessionTokens(s: Session): number {
  return s.input_tokens + s.output_tokens + s.reasoning_tokens + s.cache_read_tokens
}

/** Root-session CI checks made after the first delegation began. */
function rootCiPolls(calls: ToolCall[]): number {
  const first = calls.findIndex((c) => c.depth === 0 && c.tool === "uf_delegate_command")
  if (first === -1) return 0
  return calls.slice(first + 1).filter((c) =>
    c.depth === 0 &&
    (c.tool === "uf_finale_ci_poll" || (c.tool === "bash" && CI_CHECK.test(String(c.input?.command ?? "")))),
  ).length
}

/** Compute the measures of one run from its record and trajectory. */
export function measure(run: RunRecord, t: TrajectoryFile | null): PipelineMetrics {
  const calls = t?.toolCalls ?? []
  const delegations = calls.filter((c) => c.depth === 0 && c.tool === "uf_delegate_command")
  const sessions = t?.sessions ?? []
  const questions = t?.interactions?.questions ?? []
  const passed = run.assertions?.filter((a) => a.passed).length ?? 0
  return {
    scenario: run.scenario,
    variant: run.variant,
    rep: run.rep,
    exit_status: run.exit_status,
    assertions: run.assertions ? `${passed}/${run.assertions.length}` : "-",
    delegations: delegations.length,
    storm_aborts: delegations.filter((c) => STORM.test(callText(c))).length,
    re_delegations: Math.max(0, delegations.length - 1),
    limit_timeouts: delegations.filter((c) => !STORM.test(callText(c)) && LIMIT_TIMEOUT.test(callText(c))).length,
    root_ci_polls: rootCiPolls(calls),
    child_compactions: sessions
      .filter((s) => s.depth === 1 && s.agent !== CLASSIFIER_AGENT)
      .map((s) => s.compactions ?? 0),
    spec_review_dispatches: calls.filter((c) => SPEC_REVIEW_TOOLS.has(c.tool)).length,
    questions: questions.length,
    questions_text: questions.map((q) => q.questions.map((x) => x.question ?? x.header ?? "").join(" / ")),
    tokens: sessions.reduce((n, s) => n + sessionTokens(s), 0),
    root_tokens: sessions.filter((s) => s.depth === 0).reduce((n, s) => n + sessionTokens(s), 0),
    cost_usd: t?.usage.cost_usd ?? 0,
    duration_min: Math.round((run.duration_s / 60) * 10) / 10,
  }
}

function findRunFiles(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) out.push(...findRunFiles(p))
    else if (name === "run.json") out.push(p)
  }
  return out
}

function main(): void {
  const outDir = resolve(process.argv[2] ?? "")
  if (!process.argv[2] || !existsSync(outDir)) {
    console.error("usage: bun metrics.ts OUTPUT_DIR")
    process.exit(2)
  }
  const rows = findRunFiles(outDir).map((path) => {
    const run = JSON.parse(readFileSync(path, "utf-8")) as RunRecord
    const tPath = run.trajectory ? resolve(dirname(path), run.trajectory) : null
    const t = tPath && existsSync(tPath) ? (JSON.parse(readFileSync(tPath, "utf-8")) as TrajectoryFile) : null
    return measure(run, t)
  }).sort((a, b) => `${a.scenario}${a.variant}${a.rep}`.localeCompare(`${b.scenario}${b.variant}${b.rep}`))

  writeFileSync(join(outDir, "pipeline-metrics.json"), JSON.stringify(rows, null, 2))
  console.log("| scenario | variant | rep | exit | assertions | delegations | storm aborts | limit timeouts | re-delegations | root CI polls | compactions per child | spec reviews | questions | tokens | root tokens | cost | minutes |")
  console.log("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |")
  for (const r of rows) {
    console.log(
      `| ${r.scenario} | ${r.variant} | ${r.rep} | ${r.exit_status} | ${r.assertions} | ${r.delegations} | ${r.storm_aborts} | ${r.limit_timeouts} | ${r.re_delegations} | ${r.root_ci_polls} | ${r.child_compactions.join(", ") || "-"} | ${r.spec_review_dispatches} | ${r.questions} | ${r.tokens.toLocaleString("en-US")} | ${r.root_tokens.toLocaleString("en-US")} | $${r.cost_usd.toFixed(2)} | ${r.duration_min} |`,
    )
  }
}

if (import.meta.main) main()
