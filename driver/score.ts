/**
 * `bun run score`: score stored runs against answer keys.
 *
 * Usage:
 *   bun run score --in OUT [--in OUT ...] --out DIR
 *                 [--fixtures DIR] [--import-legacy]
 *                 [--git-sha SHA] [--git-branch NAME]
 *                 [--baseline DIR ...] [--window 3] [--alpha 0.05]
 *                 [--clamp 0.05,0.95] [--baseline-variant baseline]
 *
 * --in          run trees written by run-eval.ts (any run.json below them)
 * --fixtures    directory searched for answer-key.yaml files; a key found
 *               there wins over the snapshot stored with a run, so a
 *               corrected key re-scores old runs
 * --import-legacy  read the review-recall experiment's layout
 *               (<arm>/<fixture>/rep<N>/); needs --fixtures
 * --baseline    score directories (each holding scores.json) of earlier
 *               scheduled runs; the last --window by produced_at are pooled
 *               and every variant is compared with --baseline-variant in
 *               them (one-sided binomial test, research R5)
 *
 * Writes DIR/scores.json and DIR/report.md. Exit code 0 whatever the
 * scores (report-only); 2 on invalid input.
 */

import { execSync } from "node:child_process"
import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { Glob } from "bun"

import { AnswerKeyError, readAnswerKey, type AnswerKey } from "./answer-key.ts"
import { compare, DEFAULT_COMPARE, readBaselines, type CompareOptions } from "./compare.ts"
import { buildReport, renderMarkdown } from "./report.ts"
import { findRunRecords, loadLegacyRuns, loadRunRecord, type LoadedRun } from "./runs.ts"
import { scoreRun, type RunScore } from "./scoring.ts"

export interface ScoreArgs {
  inputs: string[]
  out: string
  fixtures: string
  legacy: boolean
  gitSha: string
  gitBranch: string
  baselines: string[]
  compare: CompareOptions
}

export class UsageError extends Error {}

/** Parse score CLI arguments. */
export function parseScoreArgs(argv: string[]): ScoreArgs {
  const args: ScoreArgs = { inputs: [], out: "", fixtures: "", legacy: false, gitSha: "", gitBranch: "", baselines: [], compare: { ...DEFAULT_COMPARE } }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const value = () => {
      const v = argv[++i]
      if (v === undefined || v.startsWith("--")) throw new UsageError(`${a} needs a value`)
      return v
    }
    switch (a) {
      case "--in": args.inputs.push(value()); break
      case "--out": args.out = value(); break
      case "--fixtures": args.fixtures = value(); break
      case "--git-sha": args.gitSha = value(); break
      case "--git-branch": args.gitBranch = value(); break
      case "--import-legacy": args.legacy = true; break
      case "--baseline": args.baselines.push(value()); break
      case "--baseline-variant": args.compare.baselineVariant = value(); break
      case "--window": {
        const v = value()
        if (!/^[1-9][0-9]*$/.test(v)) throw new UsageError("--window needs a positive integer")
        args.compare.window = Number(v)
        break
      }
      case "--alpha": {
        const v = Number(value())
        if (!(v > 0 && v < 1)) throw new UsageError("--alpha needs a number between 0 and 1")
        args.compare.alpha = v
        break
      }
      case "--clamp": {
        const parts = value().split(",").map(Number)
        if (parts.length !== 2 || !parts.every((x) => x >= 0 && x <= 1) || !(parts[0] < parts[1])) throw new UsageError("--clamp needs LO,HI with 0 <= LO < HI <= 1")
        args.compare.clamp = [parts[0], parts[1]]
        break
      }
      default: throw new UsageError(`unknown option ${a}`)
    }
  }
  if (args.inputs.length === 0) throw new UsageError("--in is required")
  if (!args.out) throw new UsageError("--out is required")
  if (args.legacy && !args.fixtures) throw new UsageError("--import-legacy needs --fixtures")
  for (const d of [...args.inputs, ...args.baselines, ...(args.fixtures ? [args.fixtures] : [])]) {
    if (!existsSync(d)) throw new UsageError(`no such directory: ${d}`)
  }
  return args
}

/** Every answer-key.yaml under dir, by scenario name. */
export function loadKeysFrom(dir: string): Map<string, AnswerKey> {
  const keys = new Map<string, AnswerKey>()
  for (const rel of [...new Glob("**/answer-key.yaml").scanSync({ cwd: dir })].sort()) {
    const key = readAnswerKey(join(dir, rel))
    if (keys.has(key.scenario)) throw new AnswerKeyError(join(dir, rel), [`scenario ${key.scenario} has two answer keys`])
    keys.set(key.scenario, key)
  }
  return keys
}

/**
 * Score runs and write the report.
 *
 * @returns Paths written and runs skipped for want of a key.
 */
export function score(args: ScoreArgs, driverSha: string | null, now = new Date()): { written: string[]; skipped: string[] } {
  const keys = args.fixtures ? loadKeysFrom(args.fixtures) : new Map<string, AnswerKey>()
  const loaded: LoadedRun[] = args.legacy
    ? args.inputs.flatMap(loadLegacyRuns)
    : args.inputs.flatMap((d) => findRunRecords(d).map(loadRunRecord))
  if (loaded.length === 0) throw new UsageError(`no runs found under ${args.inputs.join(", ")}`)

  const scores: RunScore[] = []
  const skipped: string[] = []
  for (const run of loaded) {
    let key = keys.get(run.input.scenario)
    if (!key && run.keyPath && existsSync(run.keyPath)) {
      key = readAnswerKey(run.keyPath)
      keys.set(key.scenario, key)
    }
    if (!key) {
      skipped.push(`${run.input.variant}/${run.input.scenario}/rep${run.input.rep}`)
      continue
    }
    scores.push(scoreRun(run.input, key))
  }

  const scored = new Map([...keys].filter(([s]) => scores.some((r) => r.scenario === s)))
  const first = loaded[0]
  const report = buildReport(scores, scored, {
    produced_at: now.toISOString(),
    driver_sha: driverSha,
    git_sha: args.gitSha || first.git_sha,
    git_branch: args.gitBranch || first.git_branch || "",
  })
  if (args.baselines.length > 0) {
    let baselines
    try {
      baselines = readBaselines(args.baselines)
    } catch (err) {
      throw new UsageError(err instanceof Error ? err.message : String(err))
    }
    report.comparison = compare(report, baselines, args.compare)
  }
  mkdirSync(args.out, { recursive: true })
  const jsonPath = join(args.out, "scores.json")
  const mdPath = join(args.out, "report.md")
  writeFileSync(jsonPath, JSON.stringify(report, null, 2) + "\n")
  writeFileSync(mdPath, renderMarkdown(report, scored))
  return { written: [jsonPath, mdPath], skipped }
}

function driverCommit(): string | null {
  try {
    const sha = execSync("git rev-parse HEAD", { cwd: dirname(import.meta.path), encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"] }).trim()
    return /^[0-9a-f]{40}$/.test(sha) ? sha : null
  } catch {
    return null
  }
}

/** CLI entry; returns the exit code. */
export function main(argv: string[]): number {
  try {
    const { written, skipped } = score(parseScoreArgs(argv), driverCommit())
    for (const s of skipped) console.error(`score: no answer key for ${s}; not scored`)
    for (const p of written) console.log(`score: wrote ${p}`)
    return 0
  } catch (err) {
    if (err instanceof UsageError || err instanceof AnswerKeyError || err instanceof SyntaxError || (err instanceof Error && /run record/.test(err.message))) {
      console.error(`score: ${err.message}`)
      return 2
    }
    throw err
  }
}

if (import.meta.main) process.exit(main(process.argv.slice(2)))
