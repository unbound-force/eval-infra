import { describe, expect, test } from "bun:test"

import { aggregate, crossUnions, mean } from "../aggregate.ts"
import { validateAnswerKey } from "../answer-key.ts"
import type { RunScore } from "../scoring.ts"

const present = { file: "x", pattern: "x" }
const d = (id: string) => ({ id, summary: id, requirement: "none", class: "uncovered", expected_severity: "HIGH", origin: "invented", file: ".", all: ["."], present })
const seeded = validateAnswerKey({ version: "1.0.0", scenario: "s", kind: "seeded", defects: ["A", "B", "C", "D"].map(d) })
const clean = validateAnswerKey({ version: "1.0.0", scenario: "c", kind: "clean", defects: [] })

function r(rep: number, hits: Record<string, string>, over: Partial<RunScore> = {}): RunScore {
  return {
    variant: "v", scenario: "s", rep, validity: "valid", hits: hits as RunScore["hits"], unmatched: [{}, {}].slice(0, rep % 2 + 1),
    findings: 10 + rep, blocking_findings: rep, failed_reviewer_runs: 1, cost_usd: 2, duration_s: 100,
    loop: { rounds: rep, findings_per_round: [], reraised: 0, final_verdict: "", complete: rep !== 2, source: "dispatch-metadata" },
    ...over,
  }
}

describe("aggregate", () => {
  test("seeded: per-defect tallies, recall, blocking recall, union of two", () => {
    const v = aggregate([
      r(2, { A: "MEDIUM", C: "HIGH" }),
      r(1, { A: "CRITICAL", B: "HIGH" }),
      r(3, {}, { validity: "excluded:no-first-round", cost_usd: 1 }),
    ], seeded)
    expect(v.runs_used).toBe(2)
    expect(v.runs_excluded).toEqual([{ rep: 3, reason: "no-first-round" }])
    expect(v.per_defect).toEqual({
      A: { hits: 2, severities: ["CRITICAL", "MEDIUM"], dropped: 0 },
      B: { hits: 1, severities: ["HIGH"], dropped: 0 },
      C: { hits: 1, severities: ["HIGH"], dropped: 0 },
      D: { hits: 0, severities: [], dropped: 0 },
    })
    expect(v.recall).toBe(0.5)
    expect(v.blocking_recall).toBe((2 / 4 + 1 / 4) / 2)
    expect(v.expected_blocking_recall).toBe(v.blocking_recall)
    expect(v.union2_recall).toBe(0.75)
    expect(v.false_block_rate).toBeNull()
    expect(v.findings_per_run).toBe(11.5)
    expect(v.unmatched_per_run).toBe(1.5)
    expect(v.failed_reviewer_runs).toBe(2)
    expect(v.rounds_per_run).toBe(1.5)
    expect(v.incomplete_loops).toBe(1)
    expect(v.cost_usd).toBe(5)
    expect(v.duration_s).toBe(300)
  })

  test("expected blocking recall counts only defects the key expects to block", () => {
    const mixed = validateAnswerKey({
      version: "1.0.0", scenario: "s", kind: "seeded",
      defects: [{ ...d("A"), expected_severity: "CRITICAL" }, d("B"), { ...d("C"), expected_severity: "MEDIUM" }, { ...d("D"), expected_severity: "LOW" }],
    })
    // Rated as expected: C at MEDIUM and D at LOW do not block
    const asExpected = aggregate([r(1, { A: "CRITICAL", B: "HIGH", C: "MEDIUM", D: "LOW" })], mixed)
    expect(asExpected.blocking_recall).toBe(0.5)
    expect(asExpected.expected_blocking_recall).toBe(1)
    // An over-rated C adds nothing; an under-rated B counts against
    const v = aggregate([r(1, { A: "HIGH", B: "MEDIUM", C: "CRITICAL" }), r(2, { B: "HIGH" })], mixed)
    expect(v.expected_blocking_recall).toBe((1 / 2 + 1 / 2) / 2)
    const none = validateAnswerKey({ version: "1.0.0", scenario: "s", kind: "seeded", defects: [{ ...d("A"), expected_severity: "MEDIUM" }] })
    expect(aggregate([r(1, { A: "HIGH" })], none).expected_blocking_recall).toBeNull()
    expect(aggregate([r(1, {}, { scenario: "c" })], clean).expected_blocking_recall).toBeNull()
  })

  test("union of two is null with fewer than two runs; rates null with none", () => {
    expect(aggregate([r(1, { A: "LOW" })], seeded).union2_recall).toBeNull()
    const none = aggregate([r(1, {}, { validity: "excluded:no-trajectory" })], seeded)
    expect([none.runs_used, none.recall, none.findings_per_run]).toEqual([0, null, null])
  })

  test("clean: false-block rate over valid runs", () => {
    const v = aggregate([
      r(1, {}, { scenario: "c", false_block: true }),
      r(2, {}, { scenario: "c", false_block: false }),
      r(3, {}, { scenario: "c", false_block: false }),
      r(4, {}, { scenario: "c", validity: "excluded:validity-assertions" }),
    ], clean)
    expect(v.kind).toBe("clean")
    expect(v.false_block_rate).toBeCloseTo(1 / 3)
    expect(v.recall).toBeNull()
    expect(v.per_defect).toEqual({})
  })
})

describe("crossUnions", () => {
  test("one run from each of two variants, per seeded scenario", () => {
    const runs = [
      r(1, { A: "LOW" }, { variant: "a" }),
      r(2, { B: "LOW" }, { variant: "a" }),
      r(1, { C: "LOW" }, { variant: "b" }),
      r(1, {}, { variant: "b", scenario: "c" }),
      r(2, { D: "LOW" }, { variant: "b", validity: "excluded:no-trajectory" }),
    ]
    expect(crossUnions(runs, new Map([["s", seeded], ["c", clean]]))).toEqual([{ a: "a", b: "b", scenario: "s", recall: 0.5 }])
  })
})

test("mean", () => {
  expect(mean([])).toBeNull()
  expect(mean([1, 2])).toBe(1.5)
})

describe("identical_across_reps", () => {
  test("true only with two or more valid runs sharing one round-one digest", () => {
    const same = (rep: number, over: Partial<RunScore> = {}) => r(rep, {}, { round_one_digest: "d1", ...over })
    expect(aggregate([same(1), same(2), same(3)], seeded).identical_across_reps).toBe(true)
    expect(aggregate([same(1), same(2, { round_one_digest: "d2" })], seeded).identical_across_reps).toBe(false)
    expect(aggregate([same(1)], seeded).identical_across_reps).toBe(false)
    expect(aggregate([same(1), same(2, { validity: "excluded:no-trajectory", round_one_digest: "d9" })], seeded).identical_across_reps).toBe(false)
    expect(aggregate([r(1, {}), r(2, {})], seeded).identical_across_reps).toBe(false)
  })

  test("clean runs that find nothing in every rep never count as identical", () => {
    // H2: zero round-one findings across reps is the expected outcome on a
    // clean scenario, not a sign the settings never reached the reviewers.
    const quiet = (rep: number) => r(rep, {}, { scenario: "c", round_one_digest: "none", findings: 0 })
    expect(aggregate([quiet(1), quiet(2), quiet(3)], clean).identical_across_reps).toBe(false)
  })

  test("seeded runs with identical non-empty round-one findings still count as identical", () => {
    const loud = (rep: number) => r(rep, {}, { round_one_digest: "d1", findings: 3 })
    expect(aggregate([loud(1), loud(2), loud(3)], seeded).identical_across_reps).toBe(true)
  })
})
