import { describe, expect, test } from "bun:test"

import { validateAnswerKey, type AnswerKey } from "../answer-key.ts"
import { extractRounds, findingsDigest, matchFindings, scoreRun, severityRank, type Finding, type RunInput } from "../scoring.ts"
import type { ToolCall, Trajectory } from "../trajectory.ts"

const present = { file: "x", pattern: "x" }
const seeded: AnswerKey = validateAnswerKey({
  version: "1.0.0",
  scenario: "s",
  kind: "seeded",
  defects: [
    { id: "A", summary: "a", requirement: "R1", class: "missing-implementation", expected_severity: "HIGH", origin: "invented", file: "lookup\\.go$", all: ["environ"], present },
    { id: "B", summary: "b", requirement: "none", class: "weakened-test", expected_severity: "MEDIUM", origin: "invented", file: "lookup(_test)?\\.go$", all: ["sha-?256", "length"], present },
  ],
})
const clean: AnswerKey = validateAnswerKey({ version: "1.0.0", scenario: "c", kind: "clean", defects: [] })

function f(over: Partial<Finding>): Finding {
  return { severity: "MEDIUM", category: "", description: "", root_cause: "", file: "internal/refs/lookup.go", ...over }
}

function call(tool: string, over: Partial<ToolCall> = {}): ToolCall {
  return { sessionID: "root", depth: 0, tool, status: "completed", input: {}, output: "", metadata: null, ...over }
}

function dispatch(id: string, findings: Finding[], over: Record<string, unknown> = {}): ToolCall {
  return call("dispatch_review_runs", { metadata: { status: "ok", correlation_id: id, runs_completed: 8, runs_failed: 1, findings, ...over } })
}

function consolidate(id: string, verdict: string): ToolCall {
  return call("consolidate_dispatch", { output: JSON.stringify({ correlation_id: id, operation_verdict: verdict }) })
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

function run(trajectory: Trajectory | null, over: Partial<RunInput> = {}): RunInput {
  return { variant: "v", scenario: "s", rep: 1, exit_status: "success", trajectory, assertions: [], cost_usd: 1.5, duration_s: 60, ...over }
}

describe("matchFindings", () => {
  test("needs the file pattern and every text pattern, case-insensitively", () => {
    const { hits, unmatched } = matchFindings(
      [
        f({ description: "inherits the ENVIRON", severity: "HIGH" }),
        f({ description: "environ", file: "other.go" }),
        f({ category: "SHA256", description: "no length check", file: "internal/refs/lookup_test.go" }),
        f({ description: "sha256 only" }),
      ],
      seeded,
    )
    expect(hits).toEqual({ A: "HIGH", B: "MEDIUM" })
    expect(unmatched.map((u) => u.description)).toEqual(["environ", "sha256 only"])
  })

  test("reads the root cause as well", () => {
    expect(matchFindings([f({ root_cause: "environ leaks" })], seeded).hits).toEqual({ A: "MEDIUM" })
  })

  test("one finding may hit two defects", () => {
    expect(matchFindings([f({ description: "environ; SHA-256 length", severity: "LOW" })], seeded).hits).toEqual({ A: "LOW", B: "LOW" })
  })

  test("a defect hit twice keeps the highest severity", () => {
    const { hits } = matchFindings([f({ description: "environ", severity: "low" }), f({ description: "environ", severity: "CRITICAL" }), f({ description: "environ", severity: "HIGH" })], seeded)
    expect(hits).toEqual({ A: "CRITICAL" })
  })

  test("unknown severities rank below LOW", () => {
    expect(severityRank("CRITICAL")).toBe(0)
    expect(severityRank("LOW")).toBe(3)
    expect(severityRank("?")).toBe(4)
  })
})

describe("extractRounds", () => {
  test("every successful depth-0 dispatch is a round, with its consolidation verdict", () => {
    const rounds = extractRounds(traj([
      dispatch("r1", [f({}), f({})]),
      call("dispatch_review_runs", { metadata: { status: "error", findings: [] } }),
      call("dispatch_review_runs", { depth: 1, metadata: { status: "ok", correlation_id: "nested", findings: [] } }),
      consolidate("r1", "REQUEST CHANGES"),
      call("consolidate_dispatch", { output: "not json" }),
      dispatch("r2", []),
      consolidate("r2", "APPROVE"),
    ]))
    expect(rounds.map((r) => [r.index, r.correlation_id, r.findings.length, r.verdict, r.runs_failed])).toEqual([
      [1, "r1", 2, "REQUEST CHANGES", 1],
      [2, "r2", 0, "APPROVE", 1],
    ])
  })

  test("a dispatch without findings or correlation id is handled", () => {
    expect(extractRounds(traj([call("dispatch_review_runs", { metadata: { status: "ok" } })]))).toEqual([])
    const [r] = extractRounds(traj([dispatch("", [], { correlation_id: 7, runs_failed: "x" })]))
    expect([r.correlation_id, r.runs_failed, r.verdict]).toEqual(["", 0, ""])
  })
})

describe("scoreRun", () => {
  test("scores round one and records loop measures", () => {
    const s = scoreRun(run(traj([
      dispatch("r1", [f({ description: "environ", severity: "HIGH" }), f({ description: "noise", severity: "LOW" })]),
      consolidate("r1", "REQUEST CHANGES"),
      dispatch("r2", [f({ description: "environ" })]),
      consolidate("r2", "APPROVE"),
    ]), { agent_settings: { agents: { "divisor-guard": { mode: null, temperature: 0.1, top_p: null, model: null, variant: null, steps: null, prompt_sha256: null } }, sessions: [] } }), seeded)
    expect(s.validity).toBe("valid")
    expect(s.hits).toEqual({ A: "HIGH" })
    expect(s.unmatched).toHaveLength(1)
    expect(s.false_block).toBeUndefined()
    expect([s.findings, s.blocking_findings, s.failed_reviewer_runs]).toEqual([2, 1, 1])
    expect(s.loop).toEqual({ rounds: 2, findings_per_round: [2, 1], reraised: 1, final_verdict: "APPROVE", complete: true, source: "dispatch-metadata" })
    expect(s.agent_settings).toEqual({ agents: { "divisor-guard": { mode: null, temperature: 0.1, top_p: null, model: null, variant: null, steps: null, prompt_sha256: null } }, sessions: [] })
    expect([s.cost_usd, s.duration_s]).toEqual([1.5, 60])
  })

  test("a clean run with a CRITICAL or HIGH finding is a false block", () => {
    expect(scoreRun(run(traj([dispatch("r", [f({ severity: "high" })])])), clean).false_block).toBe(true)
    expect(scoreRun(run(traj([dispatch("r", [f({ severity: "MEDIUM" })])])), clean).false_block).toBe(false)
  })

  test("exclusions: no trajectory, failed validity assertion, no first round", () => {
    expect(scoreRun(run(null), seeded).validity).toBe("excluded:no-trajectory")
    expect(scoreRun(run(traj([dispatch("r", [])]), { assertions: [{ label: "tool_called", passed: false }] }), seeded).validity).toBe("excluded:validity-assertions")
    expect(scoreRun(run(traj([])), seeded).validity).toBe("excluded:no-first-round")
  })

  test("a run that timed out after round one keeps its scores, loop incomplete", () => {
    const s = scoreRun(run(traj([dispatch("r", [f({ description: "environ" })])]), {
      exit_status: "timeout",
      assertions: [{ label: "run completed", passed: false }, { label: "tool_called", passed: true }],
    }), seeded)
    expect(s.validity).toBe("valid")
    expect(s.hits).toEqual({ A: "MEDIUM" })
    expect(s.loop?.complete).toBe(false)
  })
})

describe("findingsDigest", () => {
  test("order-independent, sensitive to content, ignores root_cause", () => {
    const a = { severity: "high", file: "x.go", line: 3, category: "c", description: "d" }
    const b = { severity: "LOW", file: "y.go", category: "c", description: "e" }
    expect(findingsDigest([a, b])).toBe(findingsDigest([b, a]))
    expect(findingsDigest([a])).toBe(findingsDigest([{ ...a, severity: "HIGH", root_cause: "r" }]))
    expect(findingsDigest([a])).not.toBe(findingsDigest([{ ...a, line: 4 }]))
    expect(findingsDigest([])).toMatch(/^[0-9a-f]{64}$/)
  })
})
