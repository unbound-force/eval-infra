/**
 * Compare a suite run with a pooled baseline (spec 037 R5, FR-011, FR-012).
 *
 * The baseline pools the last `window` score reports (by produced_at),
 * per scenario and subject: a planted defect's hit count, or the
 * false-block count on a clean scenario. The pooled rate p is clamped to
 * [lo, hi]. A branch with k hits in n runs is flagged when the one-sided
 * binomial probability is below alpha: P(X <= k | n, p) for a defect,
 * P(X >= k | n, p) for false blocks.
 */

import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"

import type { ScoreReport } from "./report.ts"

// ── Types ────────────────────────────────────────────────────

export interface CompareOptions {
  window: number
  alpha: number
  clamp: [number, number]
  /** Variant whose baseline runs are pooled; every branch variant is compared with it. */
  baselineVariant: string
}

export const DEFAULT_COMPARE: CompareOptions = { window: 3, alpha: 0.05, clamp: [0.05, 0.95], baselineVariant: "baseline" }

export interface ComparisonItem {
  variant: string
  scenario: string
  /** Defect id, or "false-block" for a clean scenario. */
  subject: string
  baseline_hits: number
  baseline_runs: number
  /** Pooled baseline rate after clamping. */
  baseline_rate: number
  branch_hits: number
  branch_runs: number
  p_value: number
  flag: "regression" | "none"
}

export interface Comparison {
  window: number
  alpha: number
  clamp: [number, number]
  baseline_variant: string
  /** produced_at and git_sha of each pooled baseline report, oldest first. */
  baselines: Array<{ produced_at: string; git_sha: string | null }>
  items: ComparisonItem[]
}

/** Hit and run counts per scenario and subject. */
type Tally = Map<string, { hits: number; runs: number }>

// ── Binomial ─────────────────────────────────────────────────

function choose(n: number, k: number): number {
  let c = 1
  for (let i = 1; i <= k; i++) c = (c * (n - k + i)) / i
  return c
}

/** P(X = k) for X ~ Binomial(n, p). */
export function binomPmf(k: number, n: number, p: number): number {
  return choose(n, k) * p ** k * (1 - p) ** (n - k)
}

/** P(X <= k). */
export function binomCdf(k: number, n: number, p: number): number {
  let s = 0
  for (let i = 0; i <= k; i++) s += binomPmf(i, n, p)
  return Math.min(1, s)
}

/** P(X >= k). */
export function binomUpper(k: number, n: number, p: number): number {
  let s = 0
  for (let i = k; i <= n; i++) s += binomPmf(i, n, p)
  return Math.min(1, s)
}

export function clampRate(p: number, [lo, hi]: [number, number]): number {
  return Math.min(hi, Math.max(lo, p))
}

// ── Tallies ──────────────────────────────────────────────────

const subjectKey = (scenario: string, subject: string) => `${scenario}\u0000${subject}`

/**
 * Hit and run counts of one variant in one report: valid runs only,
 * per planted defect on seeded scenarios and false blocks on clean ones.
 */
export function tally(report: ScoreReport, variant: string): Tally {
  const out: Tally = new Map()
  const add = (scenario: string, subject: string, hit: boolean) => {
    const k = subjectKey(scenario, subject)
    const t = out.get(k) ?? { hits: 0, runs: 0 }
    out.set(k, { hits: t.hits + (hit ? 1 : 0), runs: t.runs + 1 })
  }
  for (const v of report.variants.filter((v) => v.variant === variant)) {
    const valid = report.runs.filter((r) => r.variant === variant && r.scenario === v.scenario && r.validity === "valid")
    for (const r of valid) {
      if (v.kind === "clean") add(v.scenario, "false-block", r.false_block === true)
      else for (const id of Object.keys(v.per_defect)) add(v.scenario, id, r.hits?.[id] !== undefined)
    }
  }
  return out
}

/** The last `window` reports by produced_at, oldest first. */
export function lastWindow(reports: ScoreReport[], window: number): ScoreReport[] {
  return [...reports].sort((a, b) => a.produced_at.localeCompare(b.produced_at)).slice(-window)
}

/** Pool the baseline variant's tallies over reports. */
export function pool(reports: ScoreReport[], variant: string): Tally {
  const out: Tally = new Map()
  for (const r of reports) {
    for (const [k, t] of tally(r, variant)) {
      const p = out.get(k) ?? { hits: 0, runs: 0 }
      out.set(k, { hits: p.hits + t.hits, runs: p.runs + t.runs })
    }
  }
  return out
}

// ── Comparison ───────────────────────────────────────────────

/**
 * Compare every variant of a report with the pooled baseline. Subjects
 * the baseline never ran, or that the branch has no valid run of, are
 * left out.
 */
export function compare(report: ScoreReport, baselines: ScoreReport[], opts: CompareOptions): Comparison {
  const used = lastWindow(baselines, opts.window)
  const base = pool(used, opts.baselineVariant)
  const items: ComparisonItem[] = []
  const variants = [...new Set(report.variants.map((v) => v.variant))].sort()
  for (const variant of variants) {
    for (const [k, b] of [...tally(report, variant)].sort(([a], [c]) => a.localeCompare(c))) {
      const pooled = base.get(k)
      if (!pooled || pooled.runs === 0 || b.runs === 0) continue
      const [scenario, subject] = k.split("\u0000")
      const rate = clampRate(pooled.hits / pooled.runs, opts.clamp)
      const p_value = subject === "false-block" ? binomUpper(b.hits, b.runs, rate) : binomCdf(b.hits, b.runs, rate)
      items.push({
        variant, scenario, subject,
        baseline_hits: pooled.hits, baseline_runs: pooled.runs, baseline_rate: rate,
        branch_hits: b.hits, branch_runs: b.runs,
        p_value, flag: p_value < opts.alpha ? "regression" : "none",
      })
    }
  }
  return {
    window: opts.window, alpha: opts.alpha, clamp: opts.clamp, baseline_variant: opts.baselineVariant,
    baselines: used.map((r) => ({ produced_at: r.produced_at, git_sha: r.git_sha })),
    items,
  }
}

/** Read the scores.json of each baseline score directory. */
export function readBaselines(dirs: string[]): ScoreReport[] {
  return dirs.map((d) => {
    const path = join(d, "scores.json")
    if (!existsSync(path)) throw new Error(`baseline ${d} has no scores.json`)
    const report = JSON.parse(readFileSync(path, "utf-8")) as ScoreReport
    if (report.version !== "1.0.0") throw new Error(`baseline ${path}: unsupported score report version ${report.version}`)
    return report
  })
}
