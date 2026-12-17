/**
 * Replay uf's compaction-storm probe over a recorded child session
 * (eval-infra#135, uf#1576), without a model.
 *
 * Reads a child session's messages and parts from an OpenCode database,
 * rebuilds what `session.messages` would have returned at any instant
 * (messages and parts created by then, tool parts running or completed by
 * their own start and end times), and calls uf's real
 * `probeSubtreeActivity` every 30 seconds, as the delegation executor
 * does. It does that once for every sampling phase (0-29 s after the
 * child starts), since where the samples fall decides what the probe
 * sees, and reports the largest storm count each phase reached.
 *
 *   bun .eval/uf-pipeline/replay-storm-probe.ts OPENCODE_DB [SESSION_ID] [THRESHOLD]
 *
 * SESSION_ID defaults to every cobalt-crush-dev session in the database;
 * THRESHOLD to uf's default, 3. UF_SOURCE_DIR selects the uf scaffold
 * (default: this repository). `run.sh` keeps the database of each run in
 * OUTPUT_DIR/opencode-data.
 */

import { Database } from "bun:sqlite"
import { resolve } from "node:path"

const REPO = resolve(import.meta.dir, "..", "..")
const UF = resolve(process.env.UF_SOURCE_DIR ?? REPO, ".opencode", "lib", "delegation-budget.ts")
const POLL_MS = 30_000

interface Row { id: string; data: string; time_created: number }
interface Msg { id: string; created: number; info: Record<string, unknown>; parts: Array<{ id: string; created: number; data: Record<string, any> }> }

function load(db: Database, sessionID: string): Msg[] {
  const msgs = db.query("select id, data, time_created from message where session_id = ? order by id").all(sessionID) as Row[]
  const parts = db.query("select id, message_id, data, time_created from part where session_id = ? order by id").all(sessionID) as Array<Row & { message_id: string }>
  return msgs.map((m) => {
    const info = JSON.parse(m.data)
    return {
      id: m.id,
      created: Number(info.time?.created ?? m.time_created),
      info: { ...info, id: m.id },
      parts: parts.filter((p) => p.message_id === m.id).map((p) => ({ id: p.id, created: p.time_created, data: JSON.parse(p.data) })),
    }
  })
}

/** The latest message as session.messages would have returned it at time t. */
function latestAt(msgs: Msg[], t: number): unknown[] {
  const visible = msgs.filter((m) => m.created <= t)
  const m = visible[visible.length - 1]
  if (!m) return []
  const parts = m.parts.filter((p) => p.created <= t).map((p) => {
    const d = { ...p.data, id: p.id }
    if (d.type === "tool" && d.state?.time) {
      const { start, end } = d.state.time
      const status = end !== undefined && end <= t ? d.state.status : start !== undefined && start <= t ? "running" : "pending"
      d.state = { ...d.state, status }
    }
    return d
  })
  const completed = (m.info as any).time?.completed
  const info = { ...m.info, time: { ...(m.info as any).time, completed: completed !== undefined && completed <= t ? completed : undefined } }
  return [{ info, parts }]
}

async function replay(uf: any, msgs: Msg[], sessionID: string, threshold: number): Promise<void> {
  const start = msgs[0].created
  const end = Math.max(...msgs.map((m) => Number((m.info as any).time?.completed ?? m.created)))
  const compactions = msgs.filter((m) => m.parts.some((p) => p.data.type === "compaction")).length
  console.log(`session ${sessionID}: ${msgs.length} messages, ${compactions} compactions, ${((end - start) / 1000).toFixed(0)} s`)
  const results: Array<{ phase: number; max: number; abortAt: number | null }> = []
  for (let phase = 0; phase < POLL_MS / 1000; phase++) {
    uf.unregisterProbeState(sessionID)
    let t = start + phase * 1000
    let now = 0
    const client = {
      session: {
        messages: async () => ({ data: latestAt(msgs, now) }),
        children: async () => ({ data: [] }),
      },
    }
    let max = 0
    let abortAt: number | null = null
    for (t += POLL_MS; t <= end + POLL_MS; t += POLL_MS) {
      now = t
      const sample = await uf.probeSubtreeActivity(client, sessionID, "/", new AbortController().signal)
      const n = sample?.maxSessionCompactionsSinceProgress ?? 0
      max = Math.max(max, n)
      if (n >= threshold && abortAt === null) abortAt = (t - start) / 1000
    }
    results.push({ phase, max, abortAt })
  }
  const aborted = results.filter((r) => r.abortAt !== null)
  console.log(`  storm abort (threshold ${threshold}) in ${aborted.length}/${results.length} sampling phases`)
  console.log(`  largest count per phase: ${results.map((r) => r.max).join(" ")}`)
  if (aborted.length > 0) console.log(`  first abort at ${Math.min(...aborted.map((r) => r.abortAt!))} s after the child started`)
}

const [dbPath, onlySession, thresholdArg] = process.argv.slice(2)
if (!dbPath) {
  console.error("usage: bun replay-storm-probe.ts OPENCODE_DB [SESSION_ID] [THRESHOLD]")
  process.exit(2)
}
const uf = await import(UF)
const db = new Database(dbPath, { readonly: true })
const sessions = onlySession
  ? [onlySession]
  : (db.query("select id from session where title like 'cobalt-crush-dev%' order by id").all() as Array<{ id: string }>).map((r) => r.id)
for (const id of sessions) await replay(uf, load(db, id), id, Number(thresholdArg ?? 3))
