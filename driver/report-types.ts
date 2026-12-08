/**
 * Shared score-report types (AP-005).
 *
 * ScoreReport, Provenance, and the comparison shapes live here so that
 * report.ts (building and rendering) and compare.ts (baseline comparison)
 * never import each other: both import the shared types from this module.
 */

import type { CrossUnion, VariantScore } from "./aggregate.ts"
import type { RunScore } from "./scoring.ts"

// ── Types ────────────────────────────────────────────────────

export interface Provenance {
  produced_at: string
  driver_sha: string | null
  git_sha: string | null
  git_branch: string
}

export interface CompareOptions {
  window: number
  alpha: number
  clamp: [number, number]
  /** Variant whose baseline runs are pooled; every branch variant is compared with it. */
  baselineVariant: string
}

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

export interface ScoreReport {
  version: "1.0.0"
  produced_at: string
  driver_sha: string | null
  git_sha: string | null
  git_branch: string
  runs: RunScore[]
  variants: VariantScore[]
  cross_union: CrossUnion[]
  /** Present when the run was compared with a baseline (--baseline). */
  comparison?: Comparison
}
