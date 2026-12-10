import { describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

import { agentSettings, findProfile, parseProfile, profileDirs, ProfileError, type ServerAgent } from "../profiles.ts"
import { extractTrajectory, type SessionMessages } from "../trajectory.ts"

function dirWith(files: Record<string, unknown>): string {
  const d = mkdtempSync(join(tmpdir(), "profiles-"))
  for (const [name, body] of Object.entries(files)) writeFileSync(join(d, `${name}.json`), typeof body === "string" ? body : JSON.stringify(body))
  return d
}

describe("profile lookup", () => {
  test("--profiles-dir is searched before the driver's profiles/", () => {
    const driverRoot = mkdtempSync(join(tmpdir(), "driver-"))
    mkdirSync(join(driverRoot, "driver"))
    mkdirSync(join(driverRoot, "profiles"))
    writeFileSync(join(driverRoot, "profiles", "baseline.json"), JSON.stringify({ description: "driver's", config_override: {} }))
    writeFileSync(join(driverRoot, "profiles", "dcp.json"), JSON.stringify({ description: "driver only", config_override: {} }))
    const own = dirWith({ baseline: { description: "consumer's", config_override: {}, record_agents: "^divisor-" } })

    const dirs = profileDirs(own, join(driverRoot, "driver"))
    expect(dirs[0]).toBe(resolve(own))
    expect(dirs[1]).toBe(join(driverRoot, "profiles"))
    expect(findProfile("baseline", dirs)?.description).toBe("consumer's")
    expect(findProfile("dcp", dirs)?.description).toBe("driver only")
    expect(findProfile("missing", dirs)).toBeNull()
    expect(profileDirs("", join(driverRoot, "driver"))[0]).toBe(join(driverRoot, "profiles"))
  })

  test("findProfile rejects a name that is not a bare filename", () => {
    // H3: a profile name reaching the filesystem would silently pick a file
    // outside the profile directories.
    const dir = dirWith({})
    for (const name of ["nested/name", "back\\slash", "..", "dot/../dot", "nul\0byte"]) {
      expect(() => findProfile(name, [dir])).toThrow(ProfileError)
      expect(() => findProfile(name, [dir])).toThrow(`profile name must be a bare filename, got: ${name}`)
    }
    // A bare name that no directory holds is a miss, not an error.
    expect(findProfile("plain", [dir])).toBeNull()
  })
})

describe("profile validation", () => {
  test("record_agents must compile as a regex", () => {
    expect(parseProfile("p", "p.json", JSON.stringify({ config_override: {}, record_agents: "^divisor-" })).record_agents?.test("divisor-guard")).toBe(true)
    expect(parseProfile("p", "p.json", JSON.stringify({ config_override: {} })).record_agents).toBeNull()
    expect(() => parseProfile("p", "p.json", JSON.stringify({ record_agents: "(" }))).toThrow("record_agents does not compile")
    expect(() => parseProfile("p", "p.json", JSON.stringify({ record_agents: 3 }))).toThrow(ProfileError)
    expect(() => parseProfile("p", "p.json", JSON.stringify({ record_agents: "" }))).toThrow("non-empty regex")
  })

  test("other malformed profiles", () => {
    expect(() => parseProfile("p", "p.json", "{")).toThrow("not valid JSON")
    expect(() => parseProfile("p", "p.json", "[]")).toThrow("a profile is a JSON object")
    expect(() => parseProfile("p", "p.json", JSON.stringify({ config_override: [] }))).toThrow("config_override must be an object")
    expect(parseProfile("p", "p.json", "{}")).toMatchObject({ name: "p", description: "", config_override: {}, record_agents: null })
    expect(() => findProfile("bad", [dirWith({ bad: { record_agents: "[" } })])).toThrow(ProfileError)
  })
})

describe("agentSettings", () => {
  const agents: ServerAgent[] = [
    { name: "divisor-guard", mode: "subagent", temperature: 0.7, model: { providerID: "enmaas", modelID: "glm" }, prompt: "review" },
    { name: "divisor-adversary", mode: "subagent", topP: 0.9, steps: 40, variant: "high" },
    { name: "cobalt-crush-dev", mode: "subagent", temperature: 0.3 },
  ]
  const msg = (sessionID: string, agent: string) => ({ info: { role: "assistant", agent, providerID: "enmaas", modelID: "glm-5", cost: 0, tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } } }, parts: [] })
  const trajectory = extractTrajectory([
    { sessionID: "root", depth: 0, messages: [msg("root", "build")] },
    { sessionID: "c1", depth: 1, messages: [msg("c1", "divisor-guard")] },
    { sessionID: "c2", depth: 1, messages: [msg("c2", "cobalt-crush-dev")] },
  ] as SessionMessages[])

  test("lists the resolved settings of each matching agent and each matching session's model", () => {
    const s = agentSettings(/^divisor-/, agents, trajectory)
    expect(Object.keys(s.agents)).toEqual(["divisor-adversary", "divisor-guard"])
    expect(s.agents["divisor-guard"]).toEqual({ mode: "subagent", temperature: 0.7, top_p: null, model: "enmaas/glm", variant: null, steps: null, prompt_sha256: expect.stringMatching(/^[0-9a-f]{64}$/) })
    expect(s.agents["divisor-adversary"]).toEqual({ mode: "subagent", temperature: null, top_p: 0.9, model: null, variant: "high", steps: 40, prompt_sha256: null })
    expect(s.sessions).toEqual([{ session_id: "c1", agent: "divisor-guard", depth: 1, model: "enmaas/glm-5" }])
  })

  test("without a trajectory only agents are recorded", () => {
    expect(agentSettings(/^cobalt/, agents, null)).toEqual({ agents: { "cobalt-crush-dev": expect.objectContaining({ temperature: 0.3 }) }, sessions: [] })
  })
})
