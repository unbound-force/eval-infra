/**
 * Model-free check of the awa-resume state (eval-infra#136, uf#1578).
 *
 * Builds the fixture workdir for each latest spec-review verdict and calls
 * uf's own uf_unleash_detect_resume and relay_spec_review_gate tools on
 * it, the two decisions the issue names. Costs no model tokens: run it
 * before the full eval, and after a uf fix to see the bug is gone.
 *
 *   bun .eval/uf-pipeline/check-resume-state.ts
 *
 * Exits 0 when every verdict resumes cleanly (spec review done, relay not
 * paused), 1 when any does not. Today the APPROVE control is clean and
 * APPROVE WITH ADVISORIES is not. UF_SOURCE_DIR selects the uf scaffold,
 * as for the fixture.
 */

import { spawnSync } from "node:child_process"
import { existsSync, mkdtempSync, rmSync } from "node:fs"
import { readdir, readFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

const ROOT = resolve(import.meta.dir)
const REPO = resolve(ROOT, "..", "..")
const SETUP = join(ROOT, "fixtures", "awa-resume", "setup.sh")
const FEATURE_DIR = "openspec/changes/csv-export/"
const VERDICTS = ["APPROVE", "APPROVE WITH ADVISORIES"]

interface ToolLike {
  execute: (args: Record<string, unknown>, ctx: unknown) => Promise<string | { output: string }>
}

function run(cmd: string, args: string[], cwd: string, env: Record<string, string> = {}): void {
  const r = spawnSync(cmd, args, { cwd, env: { ...process.env, ...env }, encoding: "utf-8" })
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed: ${(r.stderr || r.stdout).slice(-2000)}`)
}

async function call(t: ToolLike, args: Record<string, unknown>): Promise<Record<string, any>> {
  const out = await t.execute(args, {})
  const text = typeof out === "string" ? out : out.output
  return JSON.parse(text)
}

async function check(verdict: string): Promise<boolean> {
  const workdir = mkdtempSync(join(tmpdir(), "awa-resume-check-"))
  try {
    run("bash", [SETUP], ROOT, { EVAL_WORKDIR: workdir, EVAL_REPO_ROOT: REPO, EVAL_LATEST_VERDICT: verdict })
    const ufDir = join(workdir, ".opencode")
    if (!existsSync(join(ufDir, "node_modules"))) {
      run("npm", ["install", "--no-audit", "--no-fund", "--silent"], ufDir)
    }
    const plugin = await import(join(ufDir, "plugins", "uf-workflow", "index.ts"))
    const exec = plugin.defaultGitExec
    const detect: ToolLike = plugin.createUnleashDetectResumeTool(exec, workdir, {
      readText: (p: string) => readFile(p, "utf8"),
      fileExists: (p: string) => existsSync(p),
      readDir: (p: string) => readdir(p),
    })
    const relay: ToolLike = plugin.createRelaySpecReviewGateTool(exec, workdir, {
      readText: (p: string) => readFile(p, "utf8"),
    })
    // The relay first: detect_resume writes its own checkpoint.
    const gate = await call(relay, { command: "uf.unleash" })
    const resume = await call(detect, { feature_dir: FEATURE_DIR, workflow_tier: "openspec" })
    const g = gate.data ?? gate
    const r = resume.data ?? resume
    const clean = g.gate_paused === false && r.all_complete === true && r.step_statuses?.spec_review === true
    console.log(`${clean ? "PASS" : "FAIL"} latest ${verdict}`)
    console.log(`  relay_spec_review_gate: gate_paused=${g.gate_paused} iteration=${g.iteration} verdict=${g.verdict}`)
    console.log(`  uf_unleash_detect_resume: resume_from=${r.resume_from} all_complete=${r.all_complete} steps=${JSON.stringify(r.step_statuses)}`)
    if (gate.status === "error" || resume.status === "error") console.log(`  errors: ${JSON.stringify([gate, resume].filter((x) => x.status === "error"))}`)
    return clean
  } finally {
    rmSync(workdir, { recursive: true, force: true })
  }
}

let ok = true
for (const verdict of VERDICTS) ok = (await check(verdict)) && ok
process.exit(ok ? 0 : 1)
