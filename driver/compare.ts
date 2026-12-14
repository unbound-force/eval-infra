/**
 * Compare a suite run with a pooled baseline (spec 037 R5, FR-011, FR-012).
 *
 * The baseline pools the last `window` score reports (by produced_at),
 * per scenario, subject and measure: a planted defect's hit count
 * (`hit`), its hits rated CRITICAL or HIGH (`blocking`, so a council that
 * still finds a defect but no longer blocks on it is caught), or the
 * false-block count on a clean scenario. The pooled rate p is clamped to
 * [lo, hi]. A branch with k hits in n runs is flagged when the one-sided
 * binomial probability is below alpha: P(X <= k | n, p) for a defect,
 * P(X >= k | n, p) for false blocks.
 */

import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { BLOCKING } from "./scoring.ts"
import type { CompareOptions, Comparison, ComparisonItem, ComparisonMeasure, ScoreReport } from "./report-types.ts"

export type { CompareOptions, Comparison, ComparisonItem, ComparisonMeasure } from "./report-types.ts"

// ── Types ────────────────────────────────────────────────────

export const DEFAULT_COMPARE: CompareOptions = { window: 3, alpha: 0.05, clamp: [0.05, 0.95], baselineVariant: "baseline" }

/** Hit and run counts per scenario, subject and measure. */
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

const subjectKey = (scenario: string, subject: string, measure: ComparisonMeasure) =>
  `${scenario}\u0000${subject}\u0000${measure}`

/** Report order within a subject: found before blocked on. */
const MEASURE_ORDER: Record<ComparisonMeasure, number> = { hit: 0, blocking: 1, "false-block": 2 }

/**
 * Hit and run counts of one variant in one report: valid runs only,
 * per planted defect (found, and found at CRITICAL or HIGH) on seeded
 * scenarios and false blocks on clean ones.
 */
export function tally(report: ScoreReport, variant: string): Tally {
  const out: Tally = new Map()
  const add = (scenario: string, subject: string, measure: ComparisonMeasure, hit: boolean) => {
    const k = subjectKey(scenario, subject, measure)
    const t = out.get(k) ?? { hits: 0, runs: 0 }
    out.set(k, { hits: t.hits + (hit ? 1 : 0), runs: t.runs + 1 })
  }
  for (const v of report.variants.filter((v) => v.variant === variant)) {
    const valid = report.runs.filter((r) => r.variant === variant && r.scenario === v.scenario && r.validity === "valid")
    for (const r of valid) {
      if (v.kind === "clean") add(v.scenario, "false-block", "false-block", r.false_block === true)
      else {
        for (const id of Object.keys(v.per_defect)) {
          const severity = r.hits?.[id]
          add(v.scenario, id, "hit", severity !== undefined)
          add(v.scenario, id, "blocking", severity !== undefined && BLOCKING.has(severity))
        }
      }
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
    const entries = [...tally(report, variant)].map(([k, t]) => {
      const [scenario, subject, measure] = k.split("\u0000") as [string, string, ComparisonMeasure]
      return { k, scenario, subject, measure, t }
    }).sort((a, b) => a.scenario.localeCompare(b.scenario) || a.subject.localeCompare(b.subject) || MEASURE_ORDER[a.measure] - MEASURE_ORDER[b.measure])
    for (const { k, scenario, subject, measure, t: b } of entries) {
      const pooled = base.get(k)
      if (!pooled || pooled.runs === 0 || b.runs === 0) continue
      const rate = clampRate(pooled.hits / pooled.runs, opts.clamp)
      const p_value = measure === "false-block" ? binomUpper(b.hits, b.runs, rate) : binomCdf(b.hits, b.runs, rate)
      items.push({
        variant, scenario, subject, measure,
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
    let parsed: unknown
    try {
      parsed = JSON.parse(readFileSync(path, "utf-8"))
    } catch (err) {
      throw new Error(`baseline ${path}: not valid JSON: ${err instanceof Error ? err.message : String(err)}`)
    }
    if (parsed === null || typeof parsed !== "object") {
      throw new Error(`baseline ${path}: not a score report object`)
    }
    const report = parsed as Record<string, unknown>
    if (report.version !== "1.0.0") {
      throw new Error(`baseline ${path}: unsupported score report version ${String(report.version)}`)
    }
    if (typeof report.produced_at !== "string" || !Array.isArray(report.runs) || !Array.isArray(report.variants)) {
      throw new Error(`baseline ${path}: malformed score report (produced_at, runs, or variants missing)`)
    }
    // Variant-level fields the tallies dereference (tally/pool read
    // variant, scenario, kind, per_defect): without this check a deeper
    // gap surfaces later as a bare TypeError with no file context.
    for (const v of report.variants) {
      if (
        v === null || typeof v !== "object" ||
        typeof (v as Record<string, unknown>).variant !== "string" ||
        typeof (v as Record<string, unknown>).scenario !== "string" ||
        typeof (v as Record<string, unknown>).kind !== "string" ||
        typeof (v as Record<string, unknown>).per_defect !== "object" || (v as Record<string, unknown>).per_defect === null
      ) {
        throw new Error(`baseline ${path}: malformed score report (a variant entry is missing variant, scenario, kind, or per_defect)`)
      }
    }
    return report as unknown as ScoreReport
  })
}
