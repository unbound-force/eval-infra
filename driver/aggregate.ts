/**
 * Aggregate run scores per variant and scenario.
 *
 * Rates are computed over valid runs only; excluded runs are listed
 * with their reasons so a reader sees what each rate rests on.
 */

import type { AnswerKey } from "./answer-key.ts"
import { BLOCKING, type RunScore } from "./scoring.ts"

// ── Types ────────────────────────────────────────────────────

export interface DefectTally {
  /** Valid runs that hit the defect. */
  hits: number
  /** Severity each hitting run gave it, in rep order. */
  severities: string[]
  /** Valid runs whose fix loop dropped the defect while it was still in the code (FR-014). */
  dropped: number
}

export interface VariantScore {
  variant: string
  scenario: string
  kind: "seeded" | "clean"
  runs_used: number
  runs_excluded: Array<{ rep: number; reason: string }>
  per_defect: Record<string, DefectTally>
  /** Mean share of defects hit by one run (seeded). */
  recall: number | null
  /** Mean share of defects hit at CRITICAL or HIGH by one run (seeded). */
  blocking_recall: number | null
  /**
   * Mean share of the defects the key expects at CRITICAL or HIGH that
   * one run hit at CRITICAL or HIGH (seeded); null when the key expects
   * none. blocking_recall counts every defect, so a council that rates
   * each defect as expected still scores below 100% on it whenever the
   * key expects some at MEDIUM or LOW.
   */
  expected_blocking_recall: number | null
  /** Mean recall of the union of two runs, over every pair (seeded); null with fewer than 2 runs. */
  union2_recall: number | null
  /** Share of runs with any CRITICAL or HIGH round-one finding (clean). */
  false_block_rate: number | null
  findings_per_run: number | null
  blocking_per_run: number | null
  unmatched_per_run: number | null
  failed_reviewer_runs: number
  /** Mean rounds per run, over valid runs. */
  rounds_per_run: number | null
  /** Mean findings per run that an earlier round already raised. */
  reraised_per_run: number | null
  /** Valid runs that recorded presence probes, so their dropped defects are known. */
  probed_runs: number
  /** Valid runs whose loop did not finish. */
  incomplete_loops: number
  /** Valid runs per final verdict ("" when the last round recorded none). */
  final_verdicts: Record<string, number>
  /**
   * True when at least two valid runs exist, at least one round-one
   * finding was raised, and every run raised the same round-one
   * findings: the variant's settings may not have reached the
   * reviewers (R2). Zero-finding runs are the expected outcome on a
   * clean scenario and never trigger the flag.
   */
  identical_across_reps: boolean
  cost_usd: number
  duration_s: number
}

export interface CrossUnion {
  a: string
  b: string
  scenario: string
  /** Mean recall of one run of a combined with one run of b, over every such pair. */
  recall: number
}

// ── Aggregation ──────────────────────────────────────────────

/**
 * Aggregate runs of one variant on one scenario.
 *
 * @param runs - Scores of that variant and scenario, any validity.
 * @param key - The scenario's answer key.
 */
export function aggregate(runs: RunScore[], key: AnswerKey): VariantScore {
  const sorted = [...runs].sort((a, b) => a.rep - b.rep)
  const valid = sorted.filter((r) => r.validity === "valid")
  const ids = key.defects.map((d) => d.id)
  const seeded = key.kind === "seeded"

  const per_defect: Record<string, DefectTally> = {}
  for (const id of ids) {
    const severities = valid.map((r) => r.hits?.[id]).filter((s): s is NonNullable<typeof s> => s !== undefined)
    const dropped = valid.filter((r) => r.loop?.dropped?.includes(id)).length
    per_defect[id] = { hits: severities.length, severities, dropped }
  }

  const recallOf = (r: RunScore) => Object.keys(r.hits ?? {}).filter((id) => ids.includes(id)).length / ids.length
  const blockingOf = (r: RunScore) =>
    Object.entries(r.hits ?? {}).filter(([id, sev]) => ids.includes(id) && BLOCKING.has(sev)).length / ids.length
  const shouldBlock = key.defects.filter((d) => BLOCKING.has(d.expected_severity)).map((d) => d.id)
  const expectedBlockingOf = (r: RunScore) =>
    shouldBlock.filter((id) => BLOCKING.has(r.hits?.[id] ?? "")).length / shouldBlock.length
  const pairs = seeded ? unionPairs(valid, valid, ids, true) : []

  return {
    variant: sorted[0]?.variant ?? "",
    scenario: sorted[0]?.scenario ?? key.scenario,
    kind: key.kind,
    runs_used: valid.length,
    runs_excluded: sorted.filter((r) => r.validity !== "valid").map((r) => ({ rep: r.rep, reason: r.validity.replace(/^excluded:/, "") })),
    per_defect,
    recall: seeded ? mean(valid.map(recallOf)) : null,
    blocking_recall: seeded ? mean(valid.map(blockingOf)) : null,
    expected_blocking_recall: seeded && shouldBlock.length > 0 ? mean(valid.map(expectedBlockingOf)) : null,
    union2_recall: seeded && pairs.length > 0 ? mean(pairs) : null,
    false_block_rate: seeded ? null : mean(valid.map((r) => (r.false_block ? 1 : 0))),
    findings_per_run: mean(valid.map((r) => r.findings ?? 0)),
    blocking_per_run: mean(valid.map((r) => r.blocking_findings ?? 0)),
    unmatched_per_run: mean(valid.map((r) => r.unmatched?.length ?? 0)),
    failed_reviewer_runs: valid.reduce((n, r) => n + (r.failed_reviewer_runs ?? 0), 0),
    rounds_per_run: mean(valid.map((r) => r.loop?.rounds ?? 0)),
    reraised_per_run: mean(valid.map((r) => r.loop?.reraised ?? 0)),
    probed_runs: valid.filter((r) => r.loop?.dropped !== undefined).length,
    incomplete_loops: valid.filter((r) => r.loop && !r.loop.complete).length,
    final_verdicts: tally(valid.filter((r) => r.loop).map((r) => r.loop!.final_verdict)),
    identical_across_reps:
      valid.length >= 2 &&
      (valid[0].findings ?? 0) > 0 &&
      valid.every((r) => r.round_one_digest !== undefined && r.round_one_digest === valid[0].round_one_digest),
    cost_usd: sorted.reduce((n, r) => n + r.cost_usd, 0),
    duration_s: sorted.reduce((n, r) => n + r.duration_s, 0),
  }
}

/**
 * Recall of one run from each of two variants combined, per seeded
 * scenario both ran.
 */
export function crossUnions(runs: RunScore[], keys: Map<string, AnswerKey>): CrossUnion[] {
  const out: CrossUnion[] = []
  const valid = runs.filter((r) => r.validity === "valid")
  const variants = [...new Set(valid.map((r) => r.variant))].sort()
  for (const [scenario, key] of [...keys].sort(([a], [b]) => a.localeCompare(b))) {
    if (key.kind !== "seeded") continue
    const ids = key.defects.map((d) => d.id)
    for (let i = 0; i < variants.length; i++) {
      for (let j = i + 1; j < variants.length; j++) {
        const ra = valid.filter((r) => r.variant === variants[i] && r.scenario === scenario)
        const rb = valid.filter((r) => r.variant === variants[j] && r.scenario === scenario)
        const pairs = unionPairs(ra, rb, ids, false)
        if (pairs.length > 0) out.push({ a: variants[i], b: variants[j], scenario, recall: mean(pairs)! })
      }
    }
  }
  return out
}

// ── Helpers ──────────────────────────────────────────────────

/** Union recall of each pair; within one list (same) each unordered pair once. */
function unionPairs(a: RunScore[], b: RunScore[], ids: string[], same: boolean): number[] {
  const out: number[] = []
  for (let i = 0; i < a.length; i++) {
    for (let j = same ? i + 1 : 0; j < b.length; j++) {
      const union = new Set([...Object.keys(a[i].hits ?? {}), ...Object.keys(b[j].hits ?? {})].filter((id) => ids.includes(id)))
      out.push(union.size / ids.length)
    }
  }
  return out
}

/** Arithmetic mean; null for an empty list. */
function tally(xs: string[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const x of [...xs].sort()) out[x] = (out[x] ?? 0) + 1
  return out
}

export function mean(xs: number[]): number | null {
  return xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length
}
