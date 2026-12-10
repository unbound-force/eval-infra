/**
 * Score one review run against its scenario's answer key.
 *
 * A council round is a depth-0 `dispatch_review_runs` call that
 * succeeded. Its metadata carries the round's complete consolidated
 * findings; the `consolidate_dispatch` summary the agent reads is cut
 * to 15, so it is used only for the round's verdict.
 */

import { createHash } from "node:crypto"

import { SEVERITIES, type AnswerKey, type Severity } from "./answer-key.ts"
import type { AgentSettings } from "./profiles.ts"
import type { ToolCall, Trajectory } from "./trajectory.ts"

// ── Types ────────────────────────────────────────────────────

/** One finding as the council reports it. */
export interface Finding {
  severity?: string
  category?: string
  description?: string
  root_cause?: string
  file?: string
  line?: number
  [key: string]: unknown
}

export interface Round {
  /** 1-based. */
  index: number
  correlation_id: string
  findings: Finding[]
  runs_completed: number
  runs_failed: number
  /** operation_verdict of the round's consolidation, "" when none was recorded. */
  verdict: string
}

/** A recorded assertion result, as assertions.json stores it. */
export interface AssertionRow {
  label: string
  passed: boolean
  detail?: string
}

/** Everything scoring needs about one stored run. */
export interface RunInput {
  variant: string
  scenario: string
  rep: number
  /** "success", "timeout", "error", "bail". */
  exit_status: string
  trajectory: Trajectory | null
  assertions: AssertionRow[] | null
  cost_usd: number
  duration_s: number
  agent_settings?: AgentSettings
  /** Presence probe per defect at the end of the run, before cleanup; absent when none was recorded. */
  probes?: Record<string, boolean>
}

export interface LoopScore {
  rounds: number
  findings_per_round: number[]
  /** Findings in rounds after the first that an earlier round already raised (R6). */
  reraised: number
  /**
   * Defects a round hit and a later round did not, still in the code at
   * the end (FR-014), in key order. Absent when the run recorded no
   * presence probes, since a drop cannot be told from a fix without them.
   */
  dropped?: string[]
  final_verdict: string
  /** False when the run stopped (timeout, error) before the council finished. */
  complete: boolean
  source: "dispatch-metadata"
}

export interface RunScore {
  variant: string
  scenario: string
  rep: number
  /** "valid" or "excluded:<reason>". */
  validity: string
  agent_settings?: AgentSettings
  /** Defect id to the highest severity among round-one findings that hit it. */
  hits?: Record<string, Severity>
  /** Round-one findings that hit no defect, in full. */
  unmatched?: Finding[]
  /** Clean scenarios: round one raised a CRITICAL or HIGH finding. */
  false_block?: boolean
  findings?: number
  /**
   * SHA-256 of round one's findings (severity, file, line, category,
   * description), order-independent: equal digests across reps suggest
   * the variant's settings did not reach the reviewers (R2).
   */
  round_one_digest?: string
  blocking_findings?: number
  failed_reviewer_runs?: number
  loop?: LoopScore
  cost_usd: number
  duration_s: number
}

export const BLOCKING: ReadonlySet<string> = new Set(["CRITICAL", "HIGH"])

/**
 * Synthetic assertion rows the driver adds when a run did not finish.
 * A run that timed out after round one keeps its round-one scores
 * (FR-015), so these do not make it invalid.
 */
const RUN_STATUS_LABELS: ReadonlySet<string> = new Set(["run completed", "trajectory"])

// ── Rounds ───────────────────────────────────────────────────

/**
 * Extract council rounds, in order, from a trajectory.
 *
 * @returns Every successful depth-0 dispatch with a findings list.
 */
export function extractRounds(trajectory: Trajectory): Round[] {
  const verdicts = new Map<string, string>()
  for (const call of trajectory.toolCalls) {
    if (call.depth !== 0 || call.tool !== "consolidate_dispatch") continue
    const out = parseJson(call.output)
    if (out && typeof out.correlation_id === "string" && typeof out.operation_verdict === "string") {
      verdicts.set(out.correlation_id, out.operation_verdict)
    }
  }

  const rounds: Round[] = []
  for (const call of trajectory.toolCalls) {
    const meta = dispatchMetadata(call)
    if (!meta) continue
    rounds.push({
      index: rounds.length + 1,
      correlation_id: meta.correlation_id,
      findings: meta.findings,
      runs_completed: num(meta.runs_completed),
      runs_failed: num(meta.runs_failed),
      verdict: verdicts.get(meta.correlation_id) ?? "",
    })
  }
  return rounds
}

function dispatchMetadata(call: ToolCall): { correlation_id: string; findings: Finding[]; runs_completed?: unknown; runs_failed?: unknown } | null {
  if (call.depth !== 0 || call.tool !== "dispatch_review_runs") return null
  const meta = call.metadata as Record<string, unknown> | null
  if (!meta || meta.status !== "ok" || !Array.isArray(meta.findings)) return null
  return {
    correlation_id: typeof meta.correlation_id === "string" ? meta.correlation_id : "",
    findings: meta.findings as Finding[],
    runs_completed: meta.runs_completed,
    runs_failed: meta.runs_failed,
  }
}

// ── Matching ─────────────────────────────────────────────────

/** The text a defect's patterns run on. */
export function findingText(f: Finding): string {
  return [f.category, f.description, f.root_cause].map((v) => String(v ?? "")).join(" ")
}

/** Severity rank, 0 for CRITICAL; unknown values rank last. */
export function severityRank(sev: string): number {
  const i = SEVERITIES.indexOf(sev as Severity)
  return i === -1 ? SEVERITIES.length : i
}

/**
 * Match findings to planted defects.
 *
 * A finding hits a defect when the defect's file pattern matches the
 * finding's file and every text pattern matches its category,
 * description or root cause. One finding may hit several defects; a
 * defect hit several times keeps the highest severity.
 */
export function matchFindings(
  findings: Finding[],
  key: AnswerKey,
): { hits: Record<string, Severity>; unmatched: Finding[] } {
  const hits: Record<string, Severity> = {}
  const unmatched: Finding[] = []
  for (const f of findings) {
    const text = findingText(f)
    const file = String(f.file ?? "")
    let matched = false
    for (const d of key.defects) {
      if (!d.file.test(file) || !d.all.every((p) => p.test(text))) continue
      matched = true
      const sev = String(f.severity ?? "").toUpperCase()
      const prev = hits[d.id]
      if (prev === undefined || severityRank(sev) < severityRank(prev)) hits[d.id] = sev as Severity
    }
    if (!matched) unmatched.push(f)
  }
  return { hits, unmatched }
}

// ── Run score ────────────────────────────────────────────────

/**
 * Score one run: validity, round-one hits, and loop measures.
 *
 * A run is excluded when it has no trajectory, a fixture validity
 * assertion failed, or the council never completed a round.
 */
export function scoreRun(run: RunInput, key: AnswerKey): RunScore {
  const base = {
    variant: run.variant,
    scenario: run.scenario,
    rep: run.rep,
    ...(run.agent_settings ? { agent_settings: run.agent_settings } : {}),
    cost_usd: run.cost_usd,
    duration_s: run.duration_s,
  }
  if (!run.trajectory) return { ...base, validity: "excluded:no-trajectory" }
  const failed = (run.assertions ?? []).filter((a) => !a.passed && !RUN_STATUS_LABELS.has(a.label))
  if (failed.length > 0) return { ...base, validity: "excluded:validity-assertions" }

  const rounds = extractRounds(run.trajectory)
  if (rounds.length === 0) return { ...base, validity: "excluded:no-first-round" }

  const first = rounds[0]
  const { hits, unmatched } = matchFindings(first.findings, key)
  const blocking = first.findings.filter((f) => BLOCKING.has(String(f.severity ?? "").toUpperCase())).length
  return {
    ...base,
    validity: "valid",
    hits,
    unmatched,
    ...(key.kind === "clean" ? { false_block: blocking > 0 } : {}),
    findings: first.findings.length,
    round_one_digest: findingsDigest(first.findings),
    blocking_findings: blocking,
    failed_reviewer_runs: first.runs_failed,
    loop: {
      rounds: rounds.length,
      findings_per_round: rounds.map((r) => r.findings.length),
      reraised: countReraised(rounds, key),
      ...(run.probes ? { dropped: droppedDefects(rounds, key, run.probes) } : {}),
      final_verdict: rounds[rounds.length - 1].verdict,
      complete: run.exit_status === "success",
      source: "dispatch-metadata",
    },
  }
}

// ── Loop measures ────────────────────────────────────────────

/**
 * Count findings raised again after a fix round (R6).
 *
 * A finding in round two or later is re-raised when an earlier round
 * hit a planted defect it hits, or, when it hits none, when an earlier
 * round had an unmatched finding with the same file and category.
 */
export function countReraised(rounds: Round[], key: AnswerKey): number {
  const seen = new Set<string>()
  let count = 0
  for (const r of rounds) {
    const marks = r.findings.map((f) => findingMarks(f, key))
    if (r.index > 1) count += marks.filter((m) => m.some((k) => seen.has(k))).length
    for (const m of marks) for (const k of m) seen.add(k)
  }
  return count
}

/** What makes a finding the same as an earlier one: its defects, or its file and category. */
function findingMarks(f: Finding, key: AnswerKey): string[] {
  const ids = Object.keys(matchFindings([f], key).hits)
  if (ids.length > 0) return ids.map((id) => `defect\u0000${id}`)
  return [`file\u0000${String(f.file ?? "")}\u0000${String(f.category ?? "").trim().toLowerCase()}`]
}

/**
 * Defects dropped by the loop (FR-014): hit in some round, missing from
 * a later round, and still present at the end by the defect's probe.
 */
export function droppedDefects(rounds: Round[], key: AnswerKey, probes: Record<string, boolean>): string[] {
  const hitIn = rounds.map((r) => new Set(Object.keys(matchFindings(r.findings, key).hits)))
  return key.defects
    .map((d) => d.id)
    .filter((id) => probes[id] === true && hitIn.some((hits, i) => hits.has(id) && hitIn.slice(i + 1).some((later) => !later.has(id))))
}

/** Order-independent digest of a round's findings. */
export function findingsDigest(findings: Finding[]): string {
  const lines = findings
    .map((f) => JSON.stringify([String(f.severity ?? "").toUpperCase(), f.file ?? "", f.line ?? null, f.category ?? "", f.description ?? ""]))
    .sort()
  return createHash("sha256").update(lines.join("\n")).digest("hex")
}

// ── Helpers ──────────────────────────────────────────────────

function parseJson(text: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(text)
    return typeof v === "object" && v !== null ? v : null
  } catch {
    return null
  }
}

function num(v: unknown): number {
  const n = Number(v ?? 0)
  return Number.isFinite(n) ? n : 0
}
