/**
 * Config profiles (variants): lookup, validation, and the agent settings
 * a run records (spec 037 FR-008, FR-009, research R2).
 *
 * A profile is profiles/<name>.json:
 *   { "description": "...", "config_override": { ... },
 *     "record_agents": "^divisor-" }
 * config_override reaches opencode through OPENCODE_CONFIG_CONTENT.
 * record_agents (optional) is a regex over agent names: each matching
 * agent's resolved settings, read from the running server, and the model
 * of each session run as a matching agent are stored in run.json.
 */

import { createHash } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"

import type { Trajectory } from "./trajectory.ts"

// ── Types ────────────────────────────────────────────────────

export interface Profile {
  name: string
  description: string
  config_override: Record<string, unknown>
  /** Compiled record_agents; null when the profile records nothing. */
  record_agents: RegExp | null
  /** File the profile was read from. */
  path: string
}

/** An agent as the server lists it (the fields recorded). */
export interface ServerAgent {
  name: string
  mode?: string
  temperature?: number
  topP?: number
  model?: { providerID: string; modelID: string }
  variant?: string
  steps?: number
  prompt?: string
  [key: string]: unknown
}

export interface AgentSettings {
  /** Resolved settings of each matching agent, by name. */
  agents: Record<string, {
    mode: string | null
    temperature: number | null
    top_p: number | null
    model: string | null
    variant: string | null
    steps: number | null
    /** SHA-256 of the agent's prompt; null when it has none. */
    prompt_sha256: string | null
  }>
  /** Each session run as a matching agent, with the model it used. */
  sessions: Array<{ session_id: string; agent: string; depth: number; model: string }>
}

export class ProfileError extends Error {}

// ── Lookup ───────────────────────────────────────────────────

/**
 * Directories searched for profiles, in order: --profiles-dir when
 * given, then the driver's own profiles/, then profiles/ under the
 * working directory and its parent (the driver's historical lookup).
 */
export function profileDirs(profilesDir: string, driverDir: string): string[] {
  const dirs = [
    ...(profilesDir ? [resolve(profilesDir)] : []),
    resolve(driverDir, "..", "profiles"),
    resolve("profiles"),
    resolve("..", "profiles"),
  ]
  return [...new Set(dirs)]
}

/** Find and validate a profile; null when no directory holds it. */
export function findProfile(name: string, dirs: string[]): Profile | null {
  if (name.includes("/") || name.includes("\\") || name.includes("..") || name.includes("\0")) {
    throw new ProfileError(`profile name must be a bare filename, got: ${name}`)
  }
  for (const dir of dirs) {
    const path = join(dir, `${name}.json`)
    if (existsSync(path)) return parseProfile(name, path, readFileSync(path, "utf-8"))
  }
  return null
}

/** Parse and validate a profile file's text. */
export function parseProfile(name: string, path: string, text: string): Profile {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (err) {
    throw new ProfileError(`${path}: not valid JSON: ${err instanceof Error ? err.message : String(err)}`)
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new ProfileError(`${path}: a profile is a JSON object`)
  const r = raw as Record<string, unknown>
  const override = r.config_override ?? {}
  if (typeof override !== "object" || override === null || Array.isArray(override)) throw new ProfileError(`${path}: config_override must be an object`)
  let record: RegExp | null = null
  if (r.record_agents !== undefined) {
    if (typeof r.record_agents !== "string" || r.record_agents === "") throw new ProfileError(`${path}: record_agents must be a non-empty regex string`)
    try {
      record = new RegExp(r.record_agents)
    } catch (err) {
      throw new ProfileError(`${path}: record_agents does not compile: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  return { name, description: typeof r.description === "string" ? r.description : "", config_override: override as Record<string, unknown>, record_agents: record, path }
}

// ── Recording ────────────────────────────────────────────────

/**
 * Settings to record for a run: each server agent matching the pattern,
 * and each trajectory session run as a matching agent.
 */
export function agentSettings(pattern: RegExp, agents: ServerAgent[], trajectory: Trajectory | null): AgentSettings {
  const out: AgentSettings = { agents: {}, sessions: [] }
  for (const a of [...agents].sort((x, y) => x.name.localeCompare(y.name))) {
    if (!pattern.test(a.name)) continue
    out.agents[a.name] = {
      mode: a.mode ?? null,
      temperature: a.temperature ?? null,
      top_p: a.topP ?? null,
      model: a.model ? `${a.model.providerID}/${a.model.modelID}` : null,
      variant: a.variant ?? null,
      steps: a.steps ?? null,
      prompt_sha256: a.prompt ? createHash("sha256").update(a.prompt).digest("hex") : null,
    }
  }
  for (const s of trajectory?.sessions ?? []) {
    if (s.agent && pattern.test(s.agent)) out.sessions.push({ session_id: s.sessionID, agent: s.agent, depth: s.depth, model: s.model })
  }
  return out
}
