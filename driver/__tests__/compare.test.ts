import { describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { binomCdf, binomUpper, clampRate, compare, DEFAULT_COMPARE, lastWindow, pool, readBaselines, tally } from "../compare.ts"
import type { VariantScore } from "../aggregate.ts"
import type { ScoreReport } from "../report.ts"
import type { RunScore } from "../scoring.ts"

/**
 * A report with one seeded scenario (defect S1) and one clean scenario.
 * seeded[i] says whether rep i hit S1, at `severity`; blocks[i] whether
 * rep i of the clean scenario was a false block.
 */
function report(variant: string, seeded: boolean[], blocks: boolean[], producedAt = "2026-12-01T00:00:00Z", extra: RunScore[] = [], severity = "HIGH"): ScoreReport {
  const runs: RunScore[] = [
    ...seeded.map((hit, i) => ({ variant, scenario: "recall-seeded", rep: i + 1, validity: "valid", hits: (hit ? { S1: severity } : {}) as RunScore["hits"], cost_usd: 0, duration_s: 0 })),
    ...blocks.map((fb, i) => ({ variant, scenario: "recall-clean", rep: i + 1, validity: "valid", false_block: fb, cost_usd: 0, duration_s: 0 })),
    ...extra,
  ]
  const variants: VariantScore[] = []
  if (seeded.length) variants.push(variantScore({ variant, scenario: "recall-seeded", kind: "seeded", runs_used: seeded.length, per_defect: { S1: { hits: 0, severities: [], dropped: 0 } } }))
  if (blocks.length) variants.push(variantScore({ variant, scenario: "recall-clean", kind: "clean", runs_used: blocks.length }))
  return { version: "1.0.0", produced_at: producedAt, driver_sha: null, git_sha: "a".repeat(40), git_branch: "main", runs, variants, cross_union: [] }
}

const all = (n: number, v: boolean) => Array.from({ length: n }, () => v)

/** A VariantScore with inert defaults; compare() only reads the tallies. */
function variantScore(over: Partial<VariantScore>): VariantScore {
  return {
    variant: "", scenario: "", kind: "seeded", runs_used: 0, runs_excluded: [], per_defect: {},
    recall: null, blocking_recall: null, expected_blocking_recall: null, union2_recall: null, false_block_rate: null,
    findings_per_run: null, blocking_per_run: null, unmatched_per_run: null,
    failed_reviewer_runs: 0, rounds_per_run: null, reraised_per_run: null, probed_runs: 0, incomplete_loops: 0, final_verdicts: {},
    identical_across_reps: false, cost_usd: 0, duration_s: 0,
    ...over,
  }
}

describe("binomial tails", () => {
  test("R5 worked values at p = 0.95, n = 3", () => {
    expect(binomCdf(2, 3, 0.95)).toBeCloseTo(0.142625, 6)
    expect(binomCdf(1, 3, 0.95)).toBeCloseTo(0.00725, 6)
    expect(binomCdf(0, 3, 0.95)).toBeCloseTo(0.000125, 6)
    expect(binomCdf(3, 3, 0.95)).toBeCloseTo(1, 6)
  })

  test("upper tail mirrors the lower", () => {
    expect(binomUpper(0, 3, 0.05)).toBeCloseTo(1, 6)
    expect(binomUpper(1, 3, 0.05)).toBeCloseTo(1 - 0.857375, 6)
    expect(binomUpper(3, 3, 0.05)).toBeCloseTo(0.000125, 6)
  })

  test("clamp to [0.05, 0.95]", () => {
    expect(clampRate(1, [0.05, 0.95])).toBe(0.95)
    expect(clampRate(0, [0.05, 0.95])).toBe(0.05)
    expect(clampRate(0.5, [0.05, 0.95])).toBe(0.5)
  })
})

describe("compare", () => {
  const baselines = [1, 2, 3].map((d) => report("baseline", all(3, true), all(3, false), `2026-11-0${d}T00:00:00Z`))

  test("a perfect baseline: 2/3 no flag, 1/3 and 0/3 flag", () => {
    for (const [hits, p, flag] of [[2, 0.142625, "none"], [1, 0.00725, "regression"], [0, 0.000125, "regression"]] as const) {
      const branch = report("baseline", [...all(hits, true), ...all(3 - hits, false)], [])
      const [item] = compare(branch, baselines, DEFAULT_COMPARE).items
      expect(item).toMatchObject({ variant: "baseline", scenario: "recall-seeded", subject: "S1", measure: "hit", baseline_hits: 9, baseline_runs: 9, baseline_rate: 0.95, branch_hits: hits, branch_runs: 3, flag })
      expect(item.p_value).toBeCloseTo(p, 6)
    }
  })

  test("an unchanged council at 3/3 never flags", () => {
    const c = compare(report("baseline", all(3, true), all(3, false)), baselines, DEFAULT_COMPARE)
    expect(c.items.map((i) => `${i.subject}/${i.measure}:${i.flag}`)).toEqual(["false-block/false-block:none", "S1/hit:none", "S1/blocking:none"])
  })

  test("a defect still found but no longer blocked on is flagged on blocking only (SC-004)", () => {
    const branch = report("weak", all(3, true), [], undefined, [], "MEDIUM")
    const c = compare(branch, baselines, DEFAULT_COMPARE)
    expect(c.items.map((i) => `${i.measure}:${i.branch_hits}/${i.branch_runs}:${i.flag}`)).toEqual(["hit:3/3:none", "blocking:0/3:regression"])
    expect(c.items[1].p_value).toBeCloseTo(binomCdf(0, 3, 0.95), 9)
  })

  test("CRITICAL counts as blocking; a baseline that never blocked cannot regress", () => {
    expect(compare(report("b", all(3, true), [], undefined, [], "CRITICAL"), baselines, DEFAULT_COMPARE).items.every((i) => i.flag === "none")).toBe(true)
    const lowBase = [report("baseline", all(3, true), [], undefined, [], "LOW")]
    const c = compare(report("b", all(3, true), [], undefined, [], "LOW"), lowBase, DEFAULT_COMPARE)
    expect(c.items.find((i) => i.measure === "blocking")).toMatchObject({ baseline_hits: 0, baseline_rate: 0.05, branch_hits: 0, flag: "none" })
  })

  test("false blocks use the upper tail", () => {
    const c = compare(report("baseline", [], [true, true, false]), baselines, DEFAULT_COMPARE)
    expect(c.items).toHaveLength(1)
    expect(c.items[0]).toMatchObject({ subject: "false-block", baseline_rate: 0.05, branch_hits: 2, flag: "regression" })
    expect(c.items[0].p_value).toBeCloseTo(binomUpper(2, 3, 0.05), 9)
    expect(compare(report("baseline", [], [true, false, false]), baselines, DEFAULT_COMPARE).items[0].flag).toBe("none")
  })

  test("every branch variant is compared with the baseline variant", () => {
    const branch = { ...report("weak", all(3, false), []), variants: [...report("weak", all(3, false), []).variants, ...report("baseline", all(3, true), []).variants] }
    branch.runs.push(...report("baseline", all(3, true), []).runs)
    const c = compare(branch, baselines, DEFAULT_COMPARE)
    expect(c.items.map((i) => `${i.variant}/${i.measure}:${i.flag}`)).toEqual(["baseline/hit:none", "baseline/blocking:none", "weak/hit:regression", "weak/blocking:regression"])
  })

  test("alpha and clamp are configurable", () => {
    const branch = report("baseline", [true, true, false], [])
    expect(compare(branch, baselines, { ...DEFAULT_COMPARE, alpha: 0.2 }).items[0].flag).toBe("regression")
    expect(compare(branch, baselines, { ...DEFAULT_COMPARE, clamp: [0.05, 0.5] }).items[0].baseline_rate).toBe(0.5)
  })

  test("subjects missing from either side are left out; excluded runs do not count", () => {
    const excluded: RunScore = { variant: "baseline", scenario: "recall-seeded", rep: 4, validity: "excluded:no-trajectory", cost_usd: 0, duration_s: 0 }
    const branch = report("baseline", all(3, true), [], undefined, [excluded])
    expect(tally(branch, "baseline").get("recall-seeded\u0000S1\u0000hit")).toEqual({ hits: 3, runs: 3 })
    expect(tally(branch, "baseline").get("recall-seeded\u0000S1\u0000blocking")).toEqual({ hits: 3, runs: 3 })
    expect(compare(branch, [report("baseline", [], all(3, false))], DEFAULT_COMPARE).items).toEqual([])
  })
})

describe("baseline window", () => {
  test("pools exactly the last --window reports by produced_at", () => {
    const reports = [
      report("baseline", all(3, false), [], "2026-11-04T00:00:00Z"),
      report("baseline", all(3, true), [], "2026-11-01T00:00:00Z"),
      report("baseline", [true, false, false], [], "2026-11-03T00:00:00Z"),
      report("baseline", [true, true, false], [], "2026-11-02T00:00:00Z"),
    ]
    expect(lastWindow(reports, 3).map((r) => r.produced_at)).toEqual(["2026-11-02T00:00:00Z", "2026-11-03T00:00:00Z", "2026-11-04T00:00:00Z"])
    expect(pool(lastWindow(reports, 3), "baseline").get("recall-seeded\u0000S1\u0000hit")).toEqual({ hits: 3, runs: 9 })
    const c = compare(report("baseline", all(3, true), []), reports, { ...DEFAULT_COMPARE, window: 2 })
    expect(c.baselines.map((b) => b.produced_at)).toEqual(["2026-11-03T00:00:00Z", "2026-11-04T00:00:00Z"])
    expect(c.items[0]).toMatchObject({ baseline_hits: 1, baseline_runs: 6 })
  })

  test("readBaselines reads scores.json and rejects a missing or wrong-version one", () => {
    const d = mkdtempSync(join(tmpdir(), "base-"))
    mkdirSync(join(d, "a"))
    writeFileSync(join(d, "a", "scores.json"), JSON.stringify(report("baseline", [true], [])))
    expect(readBaselines([join(d, "a")])).toHaveLength(1)
    expect(() => readBaselines([join(d, "missing")])).toThrow("has no scores.json")
    writeFileSync(join(d, "a", "scores.json"), JSON.stringify({ version: "2" }))
    expect(() => readBaselines([join(d, "a")])).toThrow("unsupported score report version 2")
  })

  test("readBaselines rejects a corrupt, null, or malformed scores.json", () => {
    // M4: a broken baseline directory is invalid input (exit 2), not a crash.
    const d = mkdtempSync(join(tmpdir(), "base-"))
    mkdirSync(join(d, "a"))
    writeFileSync(join(d, "a", "scores.json"), "{not json")
    expect(() => readBaselines([join(d, "a")])).toThrow("not valid JSON")
    writeFileSync(join(d, "a", "scores.json"), "null")
    expect(() => readBaselines([join(d, "a")])).toThrow("not a score report object")
    writeFileSync(join(d, "a", "scores.json"), JSON.stringify({ version: "1.0.0", produced_at: "2026-12-01T00:00:00Z", runs: [] }))
    expect(() => readBaselines([join(d, "a")])).toThrow("malformed score report")
    writeFileSync(join(d, "a", "scores.json"), JSON.stringify({ version: "1.0.0", produced_at: "2026-12-01T00:00:00Z", runs: [], variants: [{ variant: "baseline", scenario: "s", kind: "seeded" }] }))
    expect(() => readBaselines([join(d, "a")])).toThrow("a variant entry is missing variant, scenario, kind, or per_defect")
  })
})
