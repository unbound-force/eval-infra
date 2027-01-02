/**
 * Unit tests for token-capture.ts.
 *
 * The v2 event shapes are pinned to the recorded 2.6.6 stream
 * (fixtures/v2/events-all.jsonl): cumulative per-session totals in
 * `session.usage.updated`, per-turn tokens and finish reasons in
 * `session.step.ended`. The v1 shapes (`properties.info` payloads)
 * are pinned inline so the legacy path stays covered as v2 lands.
 */
import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { TokenCapture } from "../token-capture.ts"

const V2_EVENTS_PATH = join(import.meta.dir, "fixtures/v2", "events-all.jsonl")

/** All parseable events from the recorded v2 stream, in order. */
function recordedV2Events(): unknown[] {
  return readFileSync(V2_EVENTS_PATH, "utf-8")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => {
      try {
        return JSON.parse(line)
      } catch {
        return null
      }
    })
    .filter((e): e is Record<string, unknown> => e !== null)
}

describe("TokenCapture on v2", () => {
  test("populates TokenData from the recorded usage and step events", () => {
    const capture = new TokenCapture()
    for (const event of recordedV2Events()) {
      capture.handleEvent(event)
    }

    // Hand-computed from events-all.jsonl: five sessions each report
    // cumulative totals in session.usage.updated, and the snapshot sums
    // each session's latest totals. Turn counting comes from
    // session.step.ended — 8 turns, 2 finished with tool calls.
    const snap = capture.getSnapshot()
    expect(snap).toMatchObject({
      input_tokens: 18104,
      output_tokens: 209,
      reasoning_tokens: 373,
      cache_read_tokens: 37548,
      cache_creation_tokens: 0,
      turns: 8,
      tool_calls_count: 2,
    })
    expect(snap.cost_usd).toBeCloseTo(0.01173057, 12)
  })

  test("falls back to per-turn totals when no session totals arrive", () => {
    const capture = new TokenCapture()
    const steps = recordedV2Events().filter(
      (e) => (e as { type?: string }).type === "session.step.ended",
    )
    for (const event of steps) {
      capture.handleEvent(event)
    }

    // Only message-level data arrived, so the snapshot reports the
    // summed per-turn tokens instead of the (absent) session totals.
    const snap = capture.getSnapshot()
    expect(snap.input_tokens).toBe(16271)
    expect(snap.output_tokens).toBe(176)
    expect(snap.reasoning_tokens).toBe(373)
    expect(snap.cache_read_tokens).toBe(37548)
    expect(snap.cost_usd).toBeCloseTo(0.01153077, 12)
    expect(snap.turns).toBe(8)
    expect(snap.tool_calls_count).toBe(2)
  })
})

describe("TokenCapture on v1", () => {
  test("still reads the properties.info payloads", () => {
    const capture = new TokenCapture()
    const tokens = { input: 100, output: 20, reasoning: 5, cache: { read: 50, write: 10 } }
    capture.handleEvent({
      type: "session.updated",
      properties: { info: { id: "ses_v1a", cost: 0.01, tokens } },
    })
    capture.handleEvent({
      type: "message.updated",
      properties: {
        info: {
          id: "msg_1",
          role: "assistant",
          finish: "stop",
          time: { completed: 1798844535092 },
          cost: 0.01,
          tokens,
        },
      },
    })

    // Session totals are present and preferred for the token/cost
    // fields; the finished assistant message counts one turn.
    const snap = capture.getSnapshot()
    expect(snap).toMatchObject({
      input_tokens: 100,
      output_tokens: 20,
      reasoning_tokens: 5,
      cache_read_tokens: 50,
      cache_creation_tokens: 10,
      turns: 1,
      tool_calls_count: 0,
    })
    expect(snap.cost_usd).toBeCloseTo(0.01, 8)
  })
})
