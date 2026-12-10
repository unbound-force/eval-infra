/**
 * Run records: one `run.json` per fixture repetition.
 *
 * The driver writes OUT/<profile>/<fixture>/rep<K>/run.json next to the
 * rep's assertion results and a snapshot of the fixture's answer key.
 * The trajectory stays where the driver always wrote it
 * (OUT/trajectories/); run.json points at it. Scoring reads only these
 * files, so stored runs can be re-scored without running anything.
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"

import type { AgentSettings } from "./profiles.ts"
import type { AssertionRow, RunInput } from "./scoring.ts"
import type { Trajectory } from "./trajectory.ts"

// ── Types ────────────────────────────────────────────────────

export interface RunRecord {
  version: "1.0.0"
  run_id: string
  variant: string
  scenario: string
  rep: number
  exit_status: string
  error_message: string | null
  model: string
  git_sha: string | null
  git_branch: string | null
  cost_usd: number
  duration_s: number
  /** Trajectory path relative to this run.json's directory; null when none was captured. */
  trajectory: string | null
  assertions: AssertionRow[] | null
  /** Answer key snapshot next to run.json, or null when the fixture has none. */
  answer_key: string | null
  /** Resolved profile file backing this run, or null when none was applied. */
  profile_path?: string | null
  agent_settings?: AgentSettings
  /** Presence probe per planted defect, read from the workdir after the run and before cleanup (seeded keys). */
  probes?: Record<string, boolean>
}

/** A stored run ready for scoring. */
export interface LoadedRun {
  input: RunInput
  /** Answer key recorded with the run, or null. */
  keyPath: string | null
  git_sha: string | null
  git_branch: string | null
}

export const RUN_FILE = "run.json"

// ── Layout ───────────────────────────────────────────────────

/** Directory of one repetition: OUT/<profile>/<fixture>/rep<K>. */
export function repDir(output: string, profile: string, fixture: string, rep: number): string {
  return join(output, profile, fixture, `rep${rep}`)
}

/** Write a run record, making the trajectory path relative to its directory. */
export function writeRunRecord(dir: string, record: Omit<RunRecord, "trajectory"> & { trajectory: string | null }): string {
  mkdirSync(dir, { recursive: true })
  const path = join(dir, RUN_FILE)
  const rec: RunRecord = { ...record, trajectory: record.trajectory ? relative(dir, resolve(record.trajectory)) : null }
  writeFileSync(path, JSON.stringify(rec, null, 2) + "\n")
  return path
}

// ── Loading ──────────────────────────────────────────────────

/** Every run.json under root, sorted. */
export function findRunRecords(root: string): string[] {
  const out: string[] = []
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name)
      if (statSync(p).isDirectory()) walk(p)
      else if (name === RUN_FILE) out.push(p)
    }
  }
  if (existsSync(root)) walk(root)
  return out.sort()
}

/**
 * Load a run record and its trajectory.
 *
 * @throws Error when run.json is unreadable or has the wrong version.
 */
export function loadRunRecord(path: string): LoadedRun {
  const rec = JSON.parse(readFileSync(path, "utf-8")) as RunRecord
  if (rec.version !== "1.0.0") throw new Error(`${path}: unsupported run record version ${String(rec.version)}`)
  const dir = dirname(path)
  const trajPath = rec.trajectory ? join(dir, rec.trajectory) : null
  const trajectory = trajPath && existsSync(trajPath) ? readTrajectory(trajPath) : null
  return {
    input: {
      variant: rec.variant,
      scenario: rec.scenario,
      rep: rec.rep,
      exit_status: rec.exit_status,
      trajectory,
      assertions: rec.assertions,
      cost_usd: rec.cost_usd ?? 0,
      duration_s: rec.duration_s ?? 0,
      ...(rec.agent_settings ? { agent_settings: rec.agent_settings } : {}),
      ...(rec.probes ? { probes: rec.probes } : {}),
    },
    keyPath: rec.answer_key ? join(dir, rec.answer_key) : null,
    git_sha: rec.git_sha,
    git_branch: rec.git_branch,
  }
}

/**
 * Load runs from the review-recall experiment's layout,
 * OUT/<arm>/<fixture>/rep<N>/{trajectories/*.json, assertions.json}.
 *
 * The arm becomes the variant. There is no answer key snapshot; the
 * caller supplies keys by scenario name.
 */
export function loadLegacyRuns(root: string): LoadedRun[] {
  const out: LoadedRun[] = []
  for (const arm of subdirs(root)) {
    for (const fixture of subdirs(join(root, arm))) {
      for (const rep of subdirs(join(root, arm, fixture))) {
        const m = /^rep(\d+)$/.exec(rep)
        if (!m) continue
        const dir = join(root, arm, fixture, rep)
        const trajDir = join(dir, "trajectories")
        const trajFile = existsSync(trajDir) ? readdirSync(trajDir).filter((f) => f.endsWith(".json")).sort()[0] : undefined
        const trajectory = trajFile ? readTrajectory(join(trajDir, trajFile)) : null
        const assertions = readLegacyAssertions(join(dir, "assertions.json"))
        const runStatus = assertions?.find((a) => a.label === "run completed" && !a.passed)
        out.push({
          input: {
            variant: arm,
            scenario: fixture,
            rep: Number(m[1]),
            exit_status: runStatus ? String(runStatus.detail ?? "error").split(":")[0] : "success",
            trajectory,
            assertions,
            cost_usd: trajectory?.usage?.cost_usd ?? 0,
            duration_s: sessionSpan(trajectory),
          },
          keyPath: null,
          git_sha: null,
          git_branch: null,
        })
      }
    }
  }
  return out
}

// ── Helpers ──────────────────────────────────────────────────

function readTrajectory(path: string): Trajectory {
  return JSON.parse(readFileSync(path, "utf-8")) as Trajectory
}

/** assertions.json holds [{task_id, run_id, results: [...]}]; flatten the results. */
function readLegacyAssertions(path: string): AssertionRow[] | null {
  if (!existsSync(path)) return null
  const rows = JSON.parse(readFileSync(path, "utf-8")) as Array<{ results?: AssertionRow[] }>
  return rows.flatMap((r) => r.results ?? [])
}

/** Wall time from the first message to the last, in seconds. */
function sessionSpan(trajectory: Trajectory | null): number {
  const starts = (trajectory?.sessions ?? []).map((s) => s.started).filter((n): n is number => typeof n === "number")
  const ends = (trajectory?.sessions ?? []).map((s) => s.finished).filter((n): n is number => typeof n === "number")
  if (starts.length === 0 || ends.length === 0) return 0
  return (Math.max(...ends) - Math.min(...starts)) / 1000
}

function subdirs(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir).filter((n) => statSync(join(dir, n)).isDirectory()).sort()
}

/**
 * Parse a positive integer CLI value.
 *
 * @throws Error naming the option when the value is missing or not a positive integer.
 */
export function parsePositiveInt(option: string, value: string | undefined): number {
  if (value === undefined || !/^[1-9][0-9]*$/.test(value)) {
    throw new Error(`${option} needs a positive integer, got ${value === undefined ? "nothing" : JSON.stringify(value)}`)
  }
  return Number(value)
}
