/**
 * TC-006 regression test: the mode-independent profile override
 * (PR #33 review feedback, thread anchored at run-eval.ts:1009).
 *
 * Pins the policy that one profile name resolves to one server config
 * in both single-profile and matrix modes, and that a missing profile
 * clears OPENCODE_CONFIG_CONTENT. Reintroducing the old
 * `args.profile !== "baseline"` guard — or dropping the
 * clear-on-missing branch — fails this suite.
 */
import { expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { applyProfileDecision } from "../run-eval.ts"
import type { Profile } from "../profiles.ts"

// Structural CliArgs stand-in; the seam only forwards it to load.
const args = {
  fixtures: ".eval/fixtures",
  baseline: "",
  model: "stub/model",
  profile: "baseline",
  profiles: [] as string[],
  repo: "unbound-force/eval-infra",
  gitSha: "deadbeef",
  gitBranch: "test",
  output: "out",
  timeout: 60,
  exportBaseline: false,
  dryRun: false,
  epsilon: 0.1,
  tolerance: 0.05,
  answerer: "scripted" as const,
  agent: "",
  only: "",
  requireTools: [] as string[],
  reps: 1,
  repIndex: 1,
  profilesDir: "",
  port: 4096,
}

function makeProfile(
  name: string,
  configOverride: Record<string, unknown> = {},
): Profile {
  return {
    name,
    description: `${name} test profile`,
    config_override: configOverride,
    record_agents: null,
    path: `/profiles/${name}.json`,
  }
}

function recorderSeam(byName: Record<string, Profile>) {
  const calls: string[] = []
  return {
    calls,
    seam: {
      load: (name: string) => {
        calls.push(`load:${name}`)
        return byName[name] ?? null
      },
      apply: (profile: Profile) => {
        calls.push(`apply:${profile.name}`)
      },
      clear: () => {
        calls.push("clear")
      },
    },
  }
}

test("TC-006: applies a loaded profile regardless of its name", () => {
  // The pre-fix bug skipped the override for the "baseline" profile in
  // single-profile mode (the old `args.profile !== "baseline"` guard).
  for (const name of ["baseline", "weakened-no-spec-check"]) {
    const profile = makeProfile(name, { model: "stub/model" })
    const { seam, calls } = recorderSeam({ [name]: profile })
    const result = applyProfileDecision(name, args, seam)
    expect(calls).toEqual([`load:${name}`, `apply:${name}`])
    expect(result).toBe(profile)
  }
})

test("TC-006: applies a profile whose config_override is empty", () => {
  // The policy overwrites OPENCODE_CONFIG_CONTENT with "{}" — an empty
  // override is still an apply, never a skip.
  const profile = makeProfile("baseline", {})
  const { seam, calls } = recorderSeam({ baseline: profile })
  const result = applyProfileDecision("baseline", args, seam)
  expect(calls).toEqual(["load:baseline", "apply:baseline"])
  expect(result).toBe(profile)
})

test("TC-006: clears OPENCODE_CONFIG_CONTENT when the profile is missing", () => {
  const { seam, calls } = recorderSeam({})
  const result = applyProfileDecision("nope", args, seam)
  expect(calls).toEqual(["load:nope", "clear"])
  expect(result).toBeNull()
})

test("TC-006: matrix iterations each get their own decision", () => {
  // A missing name inside a --profiles matrix clears the variable rather
  // than leaving the previous profile's config active.
  const alpha = makeProfile("alpha", { model: "a" })
  const beta = makeProfile("beta", { model: "b" })
  const { seam, calls } = recorderSeam({ alpha, beta })
  for (const name of ["alpha", "missing", "beta"]) {
    applyProfileDecision(name, args, seam)
  }
  expect(calls).toEqual([
    "load:alpha",
    "apply:alpha",
    "load:missing",
    "clear",
    "load:beta",
    "apply:beta",
  ])
})

test("TC-006: main() routes both modes through applyProfileDecision", () => {
  // Wiring guard: if main() reverts to inline load/apply/clear logic the
  // call-site count below drops and this fails.
  const source = readFileSync(
    new URL("../run-eval.ts", import.meta.url),
    "utf-8",
  )
  const callSites = source.match(/applyProfileDecision\(/g) ?? []
  // One definition plus the single-mode and matrix-mode call sites.
  expect(callSites.length).toBeGreaterThanOrEqual(3)
  // The old guard's literal shape must not return.
  expect(source.includes('!== "baseline"')).toBe(false)
})

test("FR-009: main() wires the profile's record_agents and path into executeFixture", () => {
  // Wiring guard: dropping either argument from the executeFixture call
  // site in main() silently loses profile provenance in run.json.
  const source = readFileSync(
    new URL("../run-eval.ts", import.meta.url),
    "utf-8",
  )
  expect(source).toContain("profile?.record_agents ?? null")
  expect(source).toContain("profile?.path ?? null")
})

test("--profiles-dir must name an existing directory (exit 2)", () => {
  // Subprocess: parseArgs throws, main catches, and the process exits 2
  // with the message on stderr — invalid input, not a crash.
  const proc = Bun.spawnSync(
    ["bun", "run-eval.ts", "--fixtures", "unused", "--profiles-dir", "/nonexistent-xyz"],
    { cwd: join(import.meta.dir, "..") },
  )
  expect(proc.exitCode).toBe(2)
  expect(proc.stderr.toString()).toContain("--profiles-dir: no such directory: /nonexistent-xyz")
})
