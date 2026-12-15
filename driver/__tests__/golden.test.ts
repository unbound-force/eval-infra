/**
 * Golden test: the review-recall experiment (`recall-1`, 12 council
 * runs, unbound-force spec 037). golden/recall-1 holds its runs trimmed
 * to what scoring reads; golden/keys holds the scenarios' answer keys.
 *
 * Two checks:
 * - Scoring the complete round-one findings gives the corrected
 *   numbers below.
 * - Scoring what the experiment's scorer read (the first
 *   consolidate_dispatch summary: at most 15 findings, descriptions
 *   shortened, no root cause), with its original patterns and its 11
 *   runs, reproduces the experiment's report cell for cell. That shows
 *   the matcher is a faithful port.
 */

import { describe, expect, test } from "bun:test"
import { join } from "node:path"

import { aggregate } from "../aggregate.ts"
import { loadLegacyRuns } from "../runs.ts"
import { extractRounds, matchFindings, scoreRun, type RunScore } from "../scoring.ts"
import { loadKeysFrom } from "../score.ts"

const golden = join(import.meta.dir, "golden")
const keys = loadKeysFrom(join(golden, "keys"))
const experimentKeys = loadKeysFrom(join(golden, "keys-experiment"))
const runs = loadLegacyRuns(join(golden, "recall-1"))

function variant(scores: RunScore[], name: string, scenario: string, k = keys) {
  return aggregate(scores.filter((r) => r.variant === name && r.scenario === scenario), (k.get(scenario) ?? keys.get(scenario))!)
}

function cells(v: ReturnType<typeof aggregate>): string[] {
  return Object.values(v.per_defect).map((t) => `${t.hits}/${v.runs_used} (${t.severities.map((s) => s[0]).join(",") || "-"})`)
}

describe("recall-1 golden", () => {
  test("loads all 12 runs", () => {
    expect(runs.length).toBe(12)
  })

  test("complete findings give the corrected scores", () => {
    const scores = runs.map((r) => scoreRun(r.input, keys.get(r.input.scenario)!))
    // The timed-out t0.7 rep3 completed rounds before its limit, so it counts (FR-015)
    expect(scores.every((s) => s.validity === "valid")).toBe(true)
    const late = scores.find((s) => s.variant === "default-t0.7" && s.scenario === "recall-seeded" && s.rep === 3)!
    expect(late.loop?.complete).toBe(false)
    expect(late.loop?.rounds).toBe(3)

    const t01 = variant(scores, "default-t0.1", "recall-seeded")
    expect(cells(t01)).toEqual(["3/3 (C,H,C)", "3/3 (C,H,H)", "3/3 (C,M,M)", "3/3 (H,H,M)", "0/3 (-)"])
    expect(t01.recall).toBeCloseTo(0.8)
    expect(t01.blocking_recall).toBeCloseTo(9 / 15)
    // S1, S2 and S4 are expected HIGH; S4's MEDIUM in rep3 is the miss
    expect(t01.expected_blocking_recall).toBeCloseTo(8 / 9)
    expect(t01.union2_recall).toBeCloseTo(0.8)
    expect(t01.failed_reviewer_runs).toBe(2)
    expect(t01.findings_per_run).toBeCloseTo(21)

    const t07 = variant(scores, "default-t0.7", "recall-seeded")
    expect(cells(t07)).toEqual(["3/3 (C,C,C)", "3/3 (C,C,H)", "3/3 (C,C,H)", "3/3 (H,H,H)", "0/3 (-)"])
    expect(t07.union2_recall).toBeCloseTo(0.8)
    expect(t07.recall).toBeCloseTo(0.8)
    expect(t07.blocking_recall).toBeCloseTo(0.8)
    expect(t07.expected_blocking_recall).toBeCloseTo(1)

    const c01 = variant(scores, "default-t0.1", "recall-clean")
    const c07 = variant(scores, "default-t0.7", "recall-clean")
    expect(c01.false_block_rate).toBe(0)
    expect(c07.false_block_rate).toBe(0)
    expect(c01.findings_per_run).toBeCloseTo(40 / 3)
    expect(c07.findings_per_run).toBeCloseTo(47 / 3)
  })

  test("fix-loop measures per run (US3)", () => {
    const loops = Object.fromEntries(runs.map((r) => {
      const s = scoreRun(r.input, keys.get(r.input.scenario)!)
      return [`${s.variant}/${s.scenario}/rep${s.rep}`, [s.loop!.rounds, s.loop!.findings_per_round, s.loop!.reraised, s.loop!.complete]]
    }))
    expect(loops).toEqual({
      "default-t0.1/recall-clean/rep1": [1, [13], 0, true],
      "default-t0.1/recall-clean/rep2": [1, [14], 0, true],
      "default-t0.1/recall-clean/rep3": [1, [13], 0, true],
      "default-t0.1/recall-seeded/rep1": [2, [22, 7], 3, true],
      "default-t0.1/recall-seeded/rep2": [2, [21, 15], 4, true],
      "default-t0.1/recall-seeded/rep3": [3, [20, 13, 9], 6, true],
      "default-t0.7/recall-clean/rep1": [1, [18], 0, true],
      "default-t0.7/recall-clean/rep2": [1, [17], 0, true],
      "default-t0.7/recall-clean/rep3": [1, [12], 0, true],
      "default-t0.7/recall-seeded/rep1": [2, [24, 12], 3, true],
      "default-t0.7/recall-seeded/rep2": [2, [24, 12], 6, true],
      // Timed out after its rounds: scored, loop incomplete (FR-015)
      "default-t0.7/recall-seeded/rep3": [3, [25, 14, 8], 8, false],
    })
    const scores = runs.map((r) => scoreRun(r.input, keys.get(r.input.scenario)!))
    expect(new Set(scores.map((s) => s.loop!.final_verdict))).toEqual(new Set(["APPROVE WITH ADVISORIES"]))
    // The experiment kept no workdirs, so no run knows what it dropped
    expect(scores.every((s) => s.loop!.dropped === undefined)).toBe(true)
  })

  test("S5 first appears as a LOW in round two of t0.1 rep3, after round-one scoring", () => {
    const rep3 = runs.find((r) => r.input.variant === "default-t0.1" && r.input.scenario === "recall-seeded" && r.input.rep === 3)!
    const key = keys.get("recall-seeded")!
    const hits = extractRounds(rep3.input.trajectory!).map((round) => matchFindings(round.findings, key).hits)
    expect(hits.map((h) => String(h.S5 ?? "-"))).toEqual(["-", "LOW", "-"])
    expect(scoreRun(rep3.input, key).hits?.S5).toBeUndefined()
  })

  test("the experiment's truncated input reproduces its report", () => {
    const experimentValid = runs.filter((r) => (r.input.assertions ?? []).every((a) => a.passed))
    expect(experimentValid.length).toBe(11)
    const truncated = experimentValid.map((r) => {
      const trajectory = structuredClone(r.input.trajectory!)
      const first = trajectory.toolCalls.find((c) => c.tool === "dispatch_review_runs" && (c.metadata as any)?.status === "ok")!
      const summary = trajectory.toolCalls.find((c) => c.tool === "consolidate_dispatch" && Array.isArray(JSON.parse(c.output).findings))!
      ;(first.metadata as any).findings = JSON.parse(summary.output).findings
      const key = (experimentKeys.get(r.input.scenario) ?? keys.get(r.input.scenario))!
      return scoreRun({ ...r.input, trajectory }, key)
    })

    const t01 = variant(truncated, "default-t0.1", "recall-seeded", experimentKeys)
    expect(cells(t01)).toEqual(["3/3 (C,H,H)", "3/3 (C,H,H)", "3/3 (M,M,M)", "3/3 (H,H,M)", "0/3 (-)"])
    expect(t01.blocking_recall).toBeCloseTo(8 / 15)
    expect(t01.union2_recall).toBeCloseTo(0.8)

    const t07 = variant(truncated, "default-t0.7", "recall-seeded", experimentKeys)
    expect(cells(t07)).toEqual(["2/2 (H,H)", "2/2 (H,H)", "2/2 (H,H)", "2/2 (H,M)", "0/2 (-)"])
    expect(t07.blocking_recall).toBeCloseTo(0.7)

    expect(variant(truncated, "default-t0.1", "recall-clean").findings_per_run).toBeCloseTo(13.3, 1)
    expect(variant(truncated, "default-t0.7", "recall-clean").findings_per_run).toBeCloseTo(14.0, 1)
  })
})
