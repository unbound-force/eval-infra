import { describe, expect, spyOn, test } from "bun:test"
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { findRunRecords, loadLegacyRuns, loadRunRecord, parsePositiveInt, repDir, writeRunRecord, type RunRecord } from "../runs.ts"
import { loadKeysFrom, main, parseScoreArgs, score, UsageError } from "../score.ts"
import type { VariantScore } from "../aggregate.ts"
import { renderMarkdown } from "../report.ts"
import type { Comparison, ComparisonItem, ScoreReport } from "../report-types.ts"

const golden = join(import.meta.dir, "golden")

function tmp(): string {
  return mkdtempSync(join(tmpdir(), "score-"))
}

/** Lay out one golden legacy run in the driver's own layout. */
function storeRun(out: string, variant: string, scenario: string, rep: number, keyDir: string | null, over: Partial<RunRecord> = {}, from = scenario): string {
  const src = join(golden, "recall-1", "default-t0.1", from, `rep${rep}`)
  const traj = join(out, "trajectories", `${scenario}-${variant}-${rep}.json`)
  mkdirSync(join(out, "trajectories"), { recursive: true })
  cpSync(join(src, "trajectories", "run.json"), traj)
  const dir = repDir(out, variant, scenario, rep)
  if (keyDir) {
    mkdirSync(dir, { recursive: true })
    cpSync(join(keyDir, scenario, "answer-key.yaml"), join(dir, "answer-key.yaml"))
  }
  return writeRunRecord(dir, {
    version: "1.0.0", run_id: `${variant}-${rep}`, variant, scenario, rep, exit_status: "success", error_message: null,
    model: "m", git_sha: "a".repeat(40), git_branch: "feat/x", cost_usd: 0.5, duration_s: 10, trajectory: traj,
    assertions: [{ label: "tool_called", passed: true }], answer_key: keyDir ? "answer-key.yaml" : null, ...over,
  })
}

describe("run records", () => {
  test("round-trip with a relative trajectory path", () => {
    const out = tmp()
    const path = storeRun(out, "baseline", "recall-seeded", 1, join(golden, "keys"))
    expect(path).toBe(join(out, "baseline", "recall-seeded", "rep1", "run.json"))
    const rec = JSON.parse(readFileSync(path, "utf-8"))
    expect(rec.trajectory).toBe("../../../trajectories/recall-seeded-baseline-1.json")
    const loaded = loadRunRecord(path)
    expect(loaded.input.trajectory?.toolCalls.length).toBeGreaterThan(0)
    expect(loaded.keyPath).toBe(join(out, "baseline", "recall-seeded", "rep1", "answer-key.yaml"))
    expect(findRunRecords(out)).toEqual([path])
    expect(findRunRecords(join(out, "missing"))).toEqual([])
  })

  test("a run without a trajectory loads with none; a wrong version throws", () => {
    const out = tmp()
    const path = storeRun(out, "b", "recall-clean", 1, null, { trajectory: null })
    expect(loadRunRecord(path).input.trajectory).toBeNull()
    writeFileSync(path, JSON.stringify({ version: "9" }))
    expect(() => loadRunRecord(path)).toThrow("unsupported run record version 9")
  })

  test("legacy layout: arm is the variant, exit status from the run-completed assertion", () => {
    const runs = loadLegacyRuns(join(golden, "recall-1"))
    const late = runs.find((r) => r.input.variant === "default-t0.7" && r.input.scenario === "recall-seeded" && r.input.rep === 3)!
    expect(late.input.exit_status).toBe("timeout")
    expect(late.keyPath).toBeNull()
    expect(runs.find((r) => r.input.rep === 1)!.input.exit_status).toBe("success")
    expect(runs[0].input.duration_s).toBeGreaterThan(0)
    expect(loadLegacyRuns(join(golden, "missing"))).toEqual([])
  })

  test("parsePositiveInt", () => {
    expect(parsePositiveInt("--reps", "3")).toBe(3)
    for (const bad of [undefined, "0", "-1", "1.5", "x", "01"]) expect(() => parsePositiveInt("--reps", bad)).toThrow("--reps needs a positive integer")
  })
})

describe("parseScoreArgs", () => {
  test("collects repeated --in and requires --in and --out", () => {
    const d = tmp()
    expect(parseScoreArgs(["--in", d, "--in", d, "--out", "o"]).inputs).toEqual([d, d])
    expect(() => parseScoreArgs(["--out", "o"])).toThrow("--in is required")
    expect(() => parseScoreArgs(["--in", d])).toThrow("--out is required")
    expect(() => parseScoreArgs(["--in", d, "--out", "o", "--import-legacy"])).toThrow("--import-legacy needs --fixtures")
    expect(() => parseScoreArgs(["--in", join(d, "nope"), "--out", "o"])).toThrow("no such directory")
    expect(() => parseScoreArgs(["--in"])).toThrow("--in needs a value")
    expect(() => parseScoreArgs(["--bogus"])).toThrow(UsageError)
  })
})

describe("score", () => {
  test("scores stored runs with their key snapshots and writes both reports", () => {
    const out = tmp()
    for (const rep of [1, 2, 3]) storeRun(out, "baseline", "recall-seeded", rep, join(golden, "keys"))
    storeRun(out, "baseline", "recall-clean", 1, join(golden, "keys"))
    storeRun(out, "other", "recall-clean", 2, null)
    const dest = join(out, "scores")
    const { written, skipped } = score(parseScoreArgs(["--in", out, "--out", dest]), "f".repeat(40), new Date("2026-12-02T00:00:00Z"))
    expect(written).toEqual([join(dest, "scores.json"), join(dest, "report.md")])
    expect(skipped).toEqual([])

    const report: ScoreReport = JSON.parse(readFileSync(join(dest, "scores.json"), "utf-8"))
    expect(report).toMatchObject({ version: "1.0.0", produced_at: "2026-12-02T00:00:00.000Z", driver_sha: "f".repeat(40), git_sha: "a".repeat(40), git_branch: "feat/x" })
    expect(report.runs).toHaveLength(5)
    const seeded = report.variants.find((v) => v.scenario === "recall-seeded")!
    expect(seeded.per_defect.S1).toEqual({ hits: 3, severities: ["CRITICAL", "HIGH", "CRITICAL"], dropped: 0 })
    expect(report.variants.filter((v) => v.scenario === "recall-clean").map((v) => v.variant)).toEqual(["baseline", "other"])

    const md = readFileSync(join(dest, "report.md"), "utf-8")
    expect(md).toContain("## recall-seeded: round-one recall")
    expect(md).toContain("| baseline | 3 | 80% |")
    expect(md).toContain("## recall-clean: clean control")
    expect(md).toContain("## Unmatched round-one findings")
    expect(md).toContain("Branch `feat/x` at `aaaaaaaaaaaa`, driver `ffffffffffff`")
  })

  test("a key under --fixtures wins over the stored snapshot; runs with no key are skipped", () => {
    const out = tmp()
    storeRun(out, "baseline", "recall-seeded", 1, join(golden, "keys"))
    storeRun(out, "baseline", "unknown-scenario", 1, null, {}, "recall-clean")
    const { skipped } = score(parseScoreArgs(["--in", out, "--out", join(out, "s"), "--fixtures", join(golden, "keys-experiment")]), null)
    expect(skipped).toEqual(["baseline/unknown-scenario/rep1"])
    const report = JSON.parse(readFileSync(join(out, "s", "scores.json"), "utf-8"))
    // keys-experiment's looser S3 pattern also hits rep1's compound CRITICAL finding
    expect(report.runs[0].hits.S3).toBe("CRITICAL")
    expect(report.driver_sha).toBeNull()
  })

  test("cross-variant unions appear when two variants ran a seeded scenario", () => {
    const out = tmp()
    storeRun(out, "a", "recall-seeded", 1, join(golden, "keys"))
    storeRun(out, "b", "recall-seeded", 2, join(golden, "keys"))
    score(parseScoreArgs(["--in", out, "--out", join(out, "s")]), null)
    expect(readFileSync(join(out, "s", "report.md"), "utf-8")).toContain("| recall-seeded | a | b | 80% |")
  })

  test("legacy import scores the experiment's layout", () => {
    const out = tmp()
    score(parseScoreArgs(["--in", join(golden, "recall-1"), "--import-legacy", "--fixtures", join(golden, "keys"), "--out", out]), null)
    const report = JSON.parse(readFileSync(join(out, "scores.json"), "utf-8"))
    expect(report.runs).toHaveLength(12)
    expect(report.cross_union).toHaveLength(1)
    expect(report.cross_union[0]).toMatchObject({ a: "default-t0.1", b: "default-t0.7", scenario: "recall-seeded" })
    expect(report.cross_union[0].recall).toBeCloseTo(0.8)
  })
})

describe("main exit codes", () => {
  test("0 on success, 2 on invalid input, never on scores", () => {
    const err = spyOn(console, "error").mockImplementation(() => {})
    const log = spyOn(console, "log").mockImplementation(() => {})
    try {
      const out = tmp()
      storeRun(out, "baseline", "recall-seeded", 1, join(golden, "keys"))
      storeRun(out, "baseline", "nokey", 1, null, {}, "recall-clean")
      expect(main(["--in", out, "--out", join(out, "s")])).toBe(0)
      expect(err).toHaveBeenCalledWith("score: no answer key for baseline/nokey/rep1; not scored")

      expect(main(["--out", "x"])).toBe(2)
      expect(main(["--in", tmp(), "--out", "x"])).toBe(2) // no runs

      const badKeys = tmp()
      mkdirSync(join(badKeys, "k"))
      writeFileSync(join(badKeys, "k", "answer-key.yaml"), "version: '1.0.0'\nscenario: x\nkind: seeded\ndefects: []\n")
      expect(main(["--in", out, "--out", join(out, "s"), "--fixtures", badKeys])).toBe(2)

      writeFileSync(join(out, "baseline", "recall-seeded", "rep1", "run.json"), "{")
      expect(main(["--in", out, "--out", join(out, "s")])).toBe(2)
      writeFileSync(join(out, "baseline", "recall-seeded", "rep1", "run.json"), JSON.stringify({ version: "0" }))
      expect(main(["--in", out, "--out", join(out, "s")])).toBe(2)
    } finally {
      err.mockRestore()
      log.mockRestore()
    }
  })

  test("two keys for one scenario are rejected", () => {
    const dir = tmp()
    for (const d of ["a", "b"]) cpSync(join(golden, "keys", "recall-clean"), join(dir, d), { recursive: true })
    expect(() => loadKeysFrom(dir)).toThrow("has two answer keys")
  })
})

/**
 * Field names of a produced object against a schema: every key must be
 * declared where the schema closes the object, and every required key
 * present. A structural check only: values are not validated.
 */
function schemaFieldProblems(value: unknown, schema: any, at = "$"): string[] {
  if (Array.isArray(value)) return schema?.items ? value.flatMap((v, i) => schemaFieldProblems(v, schema.items, `${at}[${i}]`)) : []
  if (typeof value !== "object" || value === null || !schema?.properties) return []
  const out: string[] = []
  for (const k of schema.required ?? []) if (!(k in value)) out.push(`${at}.${k}: required`)
  for (const [k, v] of Object.entries(value)) {
    if (k in schema.properties) out.push(...schemaFieldProblems(v, schema.properties[k], `${at}.${k}`))
    else if (schema.additionalProperties === false) out.push(`${at}.${k}: not in schema`)
  }
  return out
}

test("scores.json matches the score-report schema's fields", () => {
  const out = tmp()
  score(parseScoreArgs(["--in", join(golden, "recall-1"), "--import-legacy", "--fixtures", join(golden, "keys"), "--out", out]), "f".repeat(40))
  const report = JSON.parse(readFileSync(join(out, "scores.json"), "utf-8"))
  const schema = JSON.parse(readFileSync(join(import.meta.dir, "..", "schemas", "score-report.schema.json"), "utf-8"))
  expect(schemaFieldProblems(report, schema)).toEqual([])
  expect(schemaFieldProblems({ ...report, extra: 1 }, schema)).toEqual(["$.extra: not in schema"])
})

describe("baseline comparison", () => {
  test("parses the comparison options and rejects bad values", () => {
    const d = tmp()
    const a = parseScoreArgs(["--in", d, "--out", "o", "--baseline", d, "--baseline", d, "--window", "2", "--alpha", "0.1", "--clamp", "0.1,0.9", "--baseline-variant", "main"])
    expect(a.baselines).toEqual([d, d])
    expect(a.compare).toEqual({ window: 2, alpha: 0.1, clamp: [0.1, 0.9], baselineVariant: "main" })
    expect(parseScoreArgs(["--in", d, "--out", "o"]).compare).toEqual({ window: 3, alpha: 0.05, clamp: [0.05, 0.95], baselineVariant: "baseline" })
    expect(() => parseScoreArgs(["--in", d, "--out", "o", "--window", "0"])).toThrow("--window needs a positive integer")
    expect(() => parseScoreArgs(["--in", d, "--out", "o", "--alpha", "1"])).toThrow("--alpha needs a number between 0 and 1")
    for (const c of ["0.9,0.1", "0.1", "x,y", "0,2"]) expect(() => parseScoreArgs(["--in", d, "--out", "o", "--clamp", c])).toThrow("--clamp needs LO,HI")
    expect(() => parseScoreArgs(["--in", d, "--out", "o", "--baseline", join(d, "nope")])).toThrow("no such directory")
  })

  test("an unchanged run compared with itself flags nothing; the report says so", () => {
    const out = tmp()
    for (const rep of [1, 2, 3]) storeRun(out, "baseline", "recall-seeded", rep, join(golden, "keys"))
    const base = join(out, "base")
    score(parseScoreArgs(["--in", out, "--out", base]), null, new Date("2026-11-01T00:00:00Z"))
    const dest = join(out, "branch")
    score(parseScoreArgs(["--in", out, "--out", dest, "--baseline", base]), null)
    const report: ScoreReport = JSON.parse(readFileSync(join(dest, "scores.json"), "utf-8"))
    expect(report.comparison!.baselines).toEqual([{ produced_at: "2026-11-01T00:00:00.000Z", git_sha: "a".repeat(40) }])
    expect(report.comparison!.items.map((i) => `${i.subject}/${i.measure}`)).toEqual(["S1", "S2", "S3", "S4", "S5"].flatMap((d) => [`${d}/hit`, `${d}/blocking`]))
    expect(report.comparison!.items.every((i) => i.flag === "none")).toBe(true)
    const md = readFileSync(join(dest, "report.md"), "utf-8")
    expect(md).toContain("## Comparison with the baseline")
    expect(md).toContain("No regression flagged.")
    expect(md).toContain("| baseline | recall-seeded | S1 | hit | 3/3 | 95% | 3/3 |")
  })

  test("a baseline directory without scores.json is invalid input", () => {
    const err = spyOn(console, "error").mockImplementation(() => {})
    try {
      const out = tmp()
      storeRun(out, "baseline", "recall-seeded", 1, join(golden, "keys"))
      expect(main(["--in", out, "--out", join(out, "s"), "--baseline", tmp()])).toBe(2)
      expect(err.mock.calls[0][0]).toContain("has no scores.json")
    } finally {
      err.mockRestore()
    }
  })
})

test("a report with a comparison matches the schema's fields", () => {
  const out = tmp()
  score(parseScoreArgs(["--in", join(golden, "recall-1"), "--import-legacy", "--fixtures", join(golden, "keys"), "--out", join(out, "base")]), null)
  score(parseScoreArgs(["--in", join(golden, "recall-1"), "--import-legacy", "--fixtures", join(golden, "keys"), "--out", join(out, "b"), "--baseline", join(out, "base"), "--baseline-variant", "default-t0.1"]), null)
  const report: ScoreReport = JSON.parse(readFileSync(join(out, "b", "scores.json"), "utf-8"))
  expect(report.comparison!.items.length).toBeGreaterThan(0)
  const schema = JSON.parse(readFileSync(join(import.meta.dir, "..", "schemas", "score-report.schema.json"), "utf-8"))
  expect(schemaFieldProblems(report, schema)).toEqual([])
  expect(report.variants.every((v) => typeof v.identical_across_reps === "boolean")).toBe(true)
})

describe("report rendering", () => {
  const variantScore = (over: Partial<VariantScore>): VariantScore => ({
    variant: "", scenario: "", kind: "seeded", runs_used: 0, runs_excluded: [], per_defect: {},
    recall: null, blocking_recall: null, expected_blocking_recall: null, union2_recall: null, false_block_rate: null,
    findings_per_run: null, blocking_per_run: null, unmatched_per_run: null,
    failed_reviewer_runs: 0, rounds_per_run: null, reraised_per_run: null, probed_runs: 0, incomplete_loops: 0, final_verdicts: {},
    identical_across_reps: false, cost_usd: 0, duration_s: 0,
    ...over,
  })

  const item = (over: Partial<ComparisonItem>): ComparisonItem => ({
    variant: "weak", scenario: "recall-seeded", subject: "S1", measure: "hit",
    baseline_hits: 9, baseline_runs: 9, baseline_rate: 0.95, branch_hits: 0, branch_runs: 3,
    p_value: 0.0002, flag: "regression",
    ...over,
  })

  const comparison = (items: ComparisonItem[]): Comparison => ({
    window: 3, alpha: 0.05, clamp: [0.05, 0.95], baseline_variant: "baseline",
    baselines: [{ produced_at: "2026-11-01T00:00:00Z", git_sha: "a".repeat(40) }], items,
  })

  const report = (variants: VariantScore[], cmp?: Comparison): ScoreReport => ({
    version: "1.0.0", produced_at: "2026-12-02T00:00:00Z", driver_sha: null,
    git_sha: "a".repeat(40), git_branch: "main", runs: [], variants, cross_union: [],
    ...(cmp ? { comparison: cmp } : {}),
  })

  test("a flagged comparison renders the count, the bold flag, and an exponential p", () => {
    const md = renderMarkdown(report([], comparison([
      item({}),
      item({ subject: "S2", branch_hits: 2, p_value: 0.142625, flag: "none" }),
    ])), new Map())
    expect(md).toContain("**1 regression(s) flagged.**")
    expect(md).toContain("**regression**")
    expect(md).toContain("2.0e-4") // a p below 0.001 renders exponentially
    expect(md).toContain("0.143") // 0.142625 renders to three decimals
    expect(md).toContain("| weak | recall-seeded | S1 | hit | 9/9 | 95% | 0/3 |")
  })

  test("an empty comparison says nothing was shared with the baseline", () => {
    const md = renderMarkdown(report([], comparison([])), new Map())
    expect(md).toContain("No regression flagged.")
    expect(md).toContain("Nothing to compare: no scenario and variant shared with the baseline.")
  })

  test("the identical-across-reps section lists only variants that raised findings", () => {
    const md = renderMarkdown(report([
      variantScore({ variant: "loud", scenario: "recall-seeded", runs_used: 3, identical_across_reps: true }),
      variantScore({ variant: "quiet", scenario: "recall-clean", kind: "clean", runs_used: 3, identical_across_reps: false }),
    ]), new Map())
    expect(md).toContain("## Identical across reps")
    expect(md).toContain("- loud on recall-seeded (3 runs)")
    expect(md).not.toContain("- quiet on")
  })
})
