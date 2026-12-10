/**
 * Fix-loop measures (unbound-force spec 037 US3, FR-013 to FR-015):
 * rounds and their verdicts, findings raised again after a fix round,
 * planted defects dropped while still in the code, and runs that
 * stopped after round one.
 */

import { describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { aggregate } from "../aggregate.ts"
import { validateAnswerKey, type AnswerKey } from "../answer-key.ts"
import { buildReport, renderMarkdown } from "../report.ts"
import { recordProbes } from "../run-eval.ts"
import { loadRunRecord, writeRunRecord } from "../runs.ts"
import { extractRounds, scoreRun, type Finding, type RunInput, type RunScore } from "../scoring.ts"
import type { ToolCall, Trajectory } from "../trajectory.ts"

const present = { file: "x", pattern: "x" }
const key: AnswerKey = validateAnswerKey({
  version: "1.0.0",
  scenario: "s",
  kind: "seeded",
  defects: [
    { id: "A", summary: "a", requirement: "R1", class: "missing-implementation", expected_severity: "HIGH", origin: "invented", file: "lookup\\.go$", all: ["environ"], present },
    { id: "B", summary: "b", requirement: "R2", class: "weakened-test", expected_severity: "MEDIUM", origin: "invented", file: "lookup\\.go$", all: ["sha-?256"], present },
  ],
})
const clean: AnswerKey = validateAnswerKey({ version: "1.0.0", scenario: "c", kind: "clean", defects: [] })

function f(over: Partial<Finding>): Finding {
  return { severity: "MEDIUM", category: "", description: "", root_cause: "", file: "internal/refs/lookup.go", ...over }
}

function call(tool: string, over: Partial<ToolCall> = {}): ToolCall {
  return { sessionID: "root", depth: 0, tool, status: "completed", input: {}, output: "", metadata: null, ...over }
}

/** A round: its dispatch (complete findings) and its consolidation (verdict). */
function round(id: string, verdict: string, findings: Finding[], over: Record<string, unknown> = {}): ToolCall[] {
  return [
    call("dispatch_review_runs", { metadata: { status: "ok", correlation_id: id, runs_completed: 7, runs_failed: 0, findings, ...over } }),
    call("consolidate_dispatch", { output: JSON.stringify({ correlation_id: id, operation_verdict: verdict }) }),
  ]
}

function traj(toolCalls: ToolCall[]): Trajectory {
  return {
    toolCalls,
    text: "",
    sessionCount: 1,
    sessions: [],
    usage: { input_tokens: 0, output_tokens: 0, reasoning_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0, cost_usd: 0, turns: 0, tool_calls_count: 0 },
  }
}

function run(calls: ToolCall[], over: Partial<RunInput> = {}): RunInput {
  return { variant: "v", scenario: "s", rep: 1, exit_status: "success", trajectory: traj(calls), assertions: [], cost_usd: 1, duration_s: 60, ...over }
}

const envA = f({ description: "inherits the environ", severity: "HIGH" })
const shaB = f({ description: "no sha256 check", severity: "MEDIUM" })
const style = f({ category: "style", description: "naming", file: "cmd/main.go", severity: "LOW" })

describe("rounds", () => {
  test("every depth-0 round, in order, with its verdict and run counts", () => {
    const rounds = extractRounds(traj([
      ...round("r1", "REQUEST_CHANGES", [envA, shaB], { runs_failed: 2 }),
      call("dispatch_review_runs", { depth: 1, metadata: { status: "ok", correlation_id: "nested", findings: [envA] } }),
      ...round("r2", "APPROVE", []),
    ]))
    expect(rounds.map((r) => [r.index, r.correlation_id, r.verdict, r.findings.length, r.runs_completed, r.runs_failed])).toEqual([
      [1, "r1", "REQUEST_CHANGES", 2, 7, 2],
      [2, "r2", "APPROVE", 0, 7, 0],
    ])
  })

  test("the loop gives rounds, findings per round and the final verdict", () => {
    const s = scoreRun(run([...round("r1", "REQUEST_CHANGES", [envA, shaB, style]), ...round("r2", "REQUEST_CHANGES", [envA]), ...round("r3", "APPROVE", [])]), key)
    expect(s.loop).toMatchObject({ rounds: 3, findings_per_round: [3, 1, 0], final_verdict: "APPROVE", complete: true, source: "dispatch-metadata" })
  })
})

describe("re-raised", () => {
  test("a later finding hitting a defect an earlier round hit is re-raised", () => {
    const later = f({ description: "environ still inherited", severity: "LOW" })
    const s = scoreRun(run([...round("r1", "REQUEST_CHANGES", [envA]), ...round("r2", "REQUEST_CHANGES", [later, shaB])]), key)
    // shaB is new in round two, so only the environ finding counts
    expect(s.loop?.reraised).toBe(1)
  })

  test("an unmatched finding is re-raised by the same file and category", () => {
    const sameFile = f({ category: "Style", description: "still naming", file: "cmd/main.go" })
    const otherCategory = f({ category: "performance", description: "slow", file: "cmd/main.go" })
    const otherFile = f({ category: "style", description: "naming", file: "cmd/other.go" })
    const s = scoreRun(run([...round("r1", "x", [style]), ...round("r2", "x", [sameFile, otherCategory, otherFile])]), key)
    expect(s.loop?.reraised).toBe(1)
  })

  test("counts against every earlier round, not just the one before", () => {
    const s = scoreRun(run([...round("r1", "x", [envA]), ...round("r2", "x", [shaB]), ...round("r3", "x", [envA, shaB])]), key)
    expect(s.loop?.reraised).toBe(2)
  })

  test("a one-round run re-raises nothing", () => {
    expect(scoreRun(run(round("r1", "APPROVE", [envA, envA])), key).loop?.reraised).toBe(0)
  })
})

describe("dropped", () => {
  const calls = [...round("r1", "REQUEST_CHANGES", [envA, shaB]), ...round("r2", "APPROVE", [envA])]

  test("hit in a round, missing from a later one, and still in the code at the end", () => {
    expect(scoreRun(run(calls, { probes: { A: true, B: true } }), key).loop?.dropped).toEqual(["B"])
  })

  test("not dropped when the fix loop removed the defect", () => {
    expect(scoreRun(run(calls, { probes: { A: true, B: false } }), key).loop?.dropped).toEqual([])
  })

  test("a defect first hit in a later round and kept to the end is not dropped", () => {
    const s = scoreRun(run([...round("r1", "x", [envA]), ...round("r2", "x", [envA, shaB])], { probes: { A: true, B: true } }), key)
    expect(s.loop?.dropped).toEqual([])
  })

  test("missing from any later round counts, even if raised again after", () => {
    const s = scoreRun(run([...round("r1", "x", [shaB]), ...round("r2", "x", []), ...round("r3", "x", [shaB])], { probes: { A: true, B: true } }), key)
    expect(s.loop?.dropped).toEqual(["B"])
  })

  test("unknown without probes: the run records no dropped list", () => {
    expect(scoreRun(run(calls), key).loop?.dropped).toBeUndefined()
    expect(scoreRun(run(calls, { probes: { A: true } }), key).loop?.dropped).toEqual([])
  })

  test("a clean scenario has nothing to drop", () => {
    expect(scoreRun(run(calls, { scenario: "c", probes: {} }), clean).loop?.dropped).toEqual([])
  })
})

describe("incomplete loops", () => {
  test("a run timed out after round one keeps its hits, loop incomplete", () => {
    const s = scoreRun(run(round("r1", "REQUEST_CHANGES", [envA]), { exit_status: "timeout" }), key)
    expect(s.validity).toBe("valid")
    expect(s.hits).toEqual({ A: "HIGH" })
    expect(s.loop).toMatchObject({ rounds: 1, complete: false, reraised: 0 })
  })
})

describe("run records carry probes", () => {
  test("probes round-trip through run.json into the scoring input", () => {
    const dir = mkdtempSync(join(tmpdir(), "loop-run-"))
    writeRunRecord(dir, {
      version: "1.0.0", run_id: "r", variant: "v", scenario: "s", rep: 1, exit_status: "success", error_message: null,
      model: "m", git_sha: null, git_branch: null, cost_usd: 0, duration_s: 0, trajectory: null, assertions: [], answer_key: null,
      probes: { A: true, B: false },
    })
    expect(loadRunRecord(join(dir, "run.json")).input.probes).toEqual({ A: true, B: false })
  })

  test("a record without probes loads without them", () => {
    const dir = mkdtempSync(join(tmpdir(), "loop-run-"))
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, "run.json"), JSON.stringify({
      version: "1.0.0", run_id: "r", variant: "v", scenario: "s", rep: 1, exit_status: "success", error_message: null,
      model: "m", git_sha: null, git_branch: null, cost_usd: 0, duration_s: 0, trajectory: null, assertions: [], answer_key: null,
    }))
    expect(loadRunRecord(join(dir, "run.json")).input.probes).toBeUndefined()
  })
})

describe("variant loop measures", () => {
  function scores(): RunScore[] {
    return [
      scoreRun(run([...round("r1", "REQUEST_CHANGES", [envA, shaB]), ...round("r2", "APPROVE", [envA])], { rep: 1, probes: { A: true, B: true } }), key),
      scoreRun(run([...round("r1", "REQUEST_CHANGES", [envA, shaB]), ...round("r2", "REQUEST_CHANGES", [envA, shaB]), ...round("r3", "APPROVE", [])], { rep: 2, probes: { A: false, B: false } }), key),
      scoreRun(run(round("r1", "REQUEST_CHANGES", [envA]), { rep: 3, exit_status: "timeout", probes: { A: true, B: true } }), key),
    ]
  }

  test("mean rounds and re-raised, dropped per defect, incomplete runs, final verdicts", () => {
    const v = aggregate(scores(), key)
    expect(v.rounds_per_run).toBeCloseTo(2)
    expect(v.reraised_per_run).toBeCloseTo(1)
    expect(v.per_defect.A.dropped).toBe(0)
    expect(v.per_defect.B.dropped).toBe(1)
    expect(v.probed_runs).toBe(3)
    expect(v.incomplete_loops).toBe(1)
    expect(v.final_verdicts).toEqual({ APPROVE: 2, REQUEST_CHANGES: 1 })
  })

  test("runs without probes do not count toward dropped", () => {
    const v = aggregate(scores().map((s) => ({ ...s, loop: { ...s.loop!, dropped: undefined } })), key)
    expect(v.probed_runs).toBe(0)
    expect(v.per_defect.B.dropped).toBe(0)
  })

  test("the report shows a fix-loop table when a run looped", () => {
    const md = renderMarkdown(buildReport(scores(), new Map([["s", key]]), { git_sha: null, git_branch: "", driver_sha: null, produced_at: "2026-12-10T00:00:00Z" }), new Map([["s", key]]))
    expect(md).toContain("## s: fix loop")
    expect(md).toContain("| v | 3 | 2.0 | 1.0 | B 1/3 | 1 | APPROVE 2, REQUEST_CHANGES 1 |")
  })

  test("no fix-loop table when every run stopped at one round", () => {
    const one = [scoreRun(run(round("r1", "APPROVE", [envA])), key)]
    const md = renderMarkdown(buildReport(one, new Map([["s", key]]), { git_sha: null, git_branch: "", driver_sha: null, produced_at: "2026-12-10T00:00:00Z" }), new Map([["s", key]]))
    expect(md).not.toContain("fix loop")
  })

  test("dropped reads n/a when no run recorded probes", () => {
    const unprobed = scores().map((s) => ({ ...s, loop: { ...s.loop!, dropped: undefined } }))
    const md = renderMarkdown(buildReport(unprobed, new Map([["s", key]]), { git_sha: null, git_branch: "", driver_sha: null, produced_at: "2026-12-10T00:00:00Z" }), new Map([["s", key]]))
    expect(md).toContain("| v | 3 | 2.0 | 1.0 | n/a | 1 |")
  })
})

describe("recordProbes", () => {
  function fixture(keyYaml: string | null): { fixtureDir: string; workdir: string } {
    const fixtureDir = mkdtempSync(join(tmpdir(), "loop-fixture-"))
    const workdir = mkdtempSync(join(tmpdir(), "loop-work-"))
    writeFileSync(join(workdir, "lookup.go"), "still here\n")
    if (keyYaml !== null) writeFileSync(join(fixtureDir, "answer-key.yaml"), keyYaml)
    return { fixtureDir, workdir }
  }
  const seededYaml = [
    'version: "1.0.0"', "scenario: s", "kind: seeded", "defects:",
    "  - id: A", "    summary: a", "    requirement: none", "    class: missing-implementation", "    expected_severity: HIGH",
    "    origin: invented", "    file: 'lookup\\.go$'", "    all: ['x']", "    present: { file: lookup.go, pattern: 'still here' }",
    "  - id: B", "    summary: b", "    requirement: none", "    class: missing-implementation", "    expected_severity: HIGH",
    "    origin: invented", "    file: 'lookup\\.go$'", "    all: ['x']", "    present: { file: missing.go, pattern: 'x' }", "",
  ].join("\n")

  test("a seeded key's probes, run in an isolated workdir", () => {
    const { fixtureDir, workdir } = fixture(seededYaml)
    const logs: string[] = []
    expect(recordProbes(fixtureDir, workdir, true, (m) => logs.push(m))).toEqual({ A: true, B: false })
    expect(logs).toEqual(["Presence probes: A=present B=gone"])
  })

  test("nothing for a fixture without its own workdir, without a key, or with a clean key", () => {
    const seededFx = fixture(seededYaml)
    expect(recordProbes(seededFx.fixtureDir, seededFx.workdir, false, () => {})).toBeNull()
    const none = fixture(null)
    expect(recordProbes(none.fixtureDir, none.workdir, true, () => {})).toBeNull()
    const cleanFx = fixture('version: "1.0.0"\nscenario: c\nkind: clean\ndefects: []\n')
    expect(recordProbes(cleanFx.fixtureDir, cleanFx.workdir, true, () => {})).toBeNull()
  })

  test("an unreadable key is logged, not fatal", () => {
    const { fixtureDir, workdir } = fixture("version: [\n")
    const logs: string[] = []
    expect(recordProbes(fixtureDir, workdir, true, (m) => logs.push(m))).toBeNull()
    expect(logs[0]).toStartWith("Could not evaluate presence probes:")
  })
})
