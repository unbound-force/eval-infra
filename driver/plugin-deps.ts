/**
 * Pre-install OpenCode's plugin dependency before the server starts.
 *
 * At start-up OpenCode installs `@opencode-ai/plugin` (at its own
 * version) into every config directory: the global one, each
 * `.opencode` from the project up to the git root, `~/.opencode`, and
 * OPENCODE_CONFIG_DIR. It does this with its built-in npm installer,
 * which on a cold npm cache also resolves the package's optional peers
 * (react, solid-js, @opentui/*, ...) from full registry metadata and
 * grows to many gigabytes. On a fresh CI runner that is enough to kill
 * the runner (eval-infra#51).
 *
 * OpenCode skips a directory when `node_modules` exists and
 * `package-lock.json` locks every dependency `package.json` declares
 * plus `@opencode-ai/plugin`. Installing it first with npm, which does
 * not fetch the optional peers, satisfies that check in seconds.
 *
 * Everything here is best-effort: a failed pre-install is logged and
 * OpenCode falls back to installing the dependency itself.
 */

import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join, resolve } from "node:path"

/** The package OpenCode installs into each config directory. */
export const PLUGIN_PACKAGE = "@opencode-ai/plugin"

/** Result of running a command. `error` is set when it could not start or timed out. */
export interface RunResult {
  status: number | null
  stdout: string
  stderr: string
  error?: Error
}

/** Runs a command; injectable for tests. */
export type Runner = (cmd: string, args: string[], cwd: string) => RunResult

const DEP_FIELDS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"] as const

const NPM_TIMEOUT_MS = 5 * 60_000

const defaultRunner: Runner = (cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf-8", timeout: NPM_TIMEOUT_MS })
  return { status: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "", error: r.error }
}

// ── Directories ──────────────────────────────────────────────

/**
 * The directories OpenCode installs its plugin dependency into, in its
 * own order (ConfigPaths.directories in opencode 1.18/1.19).
 *
 * @param projectDir - Directory the server runs in.
 * @param env - Environment the server runs with.
 * @param home - Home directory.
 */
export function configDirectories(
  projectDir: string,
  env: NodeJS.ProcessEnv = process.env,
  home: string = homedir(),
): string[] {
  const dirs: string[] = [join(env.XDG_CONFIG_HOME || join(home, ".config"), "opencode")]

  if (!flag(env.OPENCODE_DISABLE_PROJECT_CONFIG)) {
    const start = realpath(resolve(projectDir))
    const stop = gitToplevel(start)
    for (let dir = start; ; dir = dirname(dir)) {
      if (isDirectory(join(dir, ".opencode"))) dirs.push(join(dir, ".opencode"))
      if (dir === stop || dirname(dir) === dir) break
    }
  }

  if (isDirectory(join(home, ".opencode"))) dirs.push(join(home, ".opencode"))
  if (env.OPENCODE_CONFIG_DIR) dirs.push(resolve(env.OPENCODE_CONFIG_DIR))

  return [...new Set(dirs)]
}

// ── Install check ────────────────────────────────────────────

/**
 * Whether OpenCode would run its own install in `dir`: no
 * `node_modules`, or a dependency declared in `package.json` (or the
 * plugin package) missing from the root of `package-lock.json`.
 */
export function needsInstall(dir: string): boolean {
  if (!existsSync(join(dir, "node_modules"))) return true
  const pkg = readJson(join(dir, "package.json"))
  const root = readJson(join(dir, "package-lock.json"))?.packages?.[""] ?? {}
  const locked = new Set(DEP_FIELDS.flatMap((field) => Object.keys(root[field] ?? {})))
  const declared = [...DEP_FIELDS.flatMap((field) => Object.keys(pkg?.[field] ?? {})), PLUGIN_PACKAGE]
  return declared.some((name) => !locked.has(name))
}

// ── Pre-install ──────────────────────────────────────────────

export interface PreinstallOptions {
  /** Directory the server will run in. */
  projectDir: string
  log: (msg: string) => void
  /** Environment the server will run with (default: process.env). */
  env?: NodeJS.ProcessEnv
  /** Home directory (default: os.homedir()). */
  home?: string
  /** Command runner (default: spawnSync). */
  run?: Runner
}

/** What the pre-install did in one directory. */
export interface PreinstallOutcome {
  dir: string
  status: "installed" | "present" | "failed"
}

/**
 * Install OpenCode's plugin dependency with npm into every directory
 * OpenCode would install it into, skipping those already satisfied.
 * Never throws.
 */
export function preinstallPluginDeps(opts: PreinstallOptions): PreinstallOutcome[] {
  const run = opts.run ?? defaultRunner
  const dirs = configDirectories(opts.projectDir, opts.env ?? process.env, opts.home ?? homedir())
  const pending = dirs.filter((dir) => needsInstall(dir))
  const outcomes: PreinstallOutcome[] = dirs
    .filter((dir) => !pending.includes(dir))
    .map((dir) => ({ dir, status: "present" as const }))
  if (pending.length === 0) return outcomes

  const version = opencodeVersion(run, opts.projectDir)
  const spec = version ? `${PLUGIN_PACKAGE}@${version}` : PLUGIN_PACKAGE

  for (const dir of pending) {
    const started = Date.now()
    try {
      mkdirSync(dir, { recursive: true })
      // Without a package.json npm would install into the nearest
      // ancestor that has one.
      if (!existsSync(join(dir, "package.json"))) writeFileSync(join(dir, "package.json"), "{}\n")
    } catch (err) {
      opts.log(`Plugin dependency pre-install skipped for ${dir}: ${(err as Error).message}`)
      outcomes.push({ dir, status: "failed" })
      continue
    }
    const result = run(
      "npm",
      ["install", "--prefix", dir, "--save-exact", "--ignore-scripts", "--no-audit", "--no-fund", spec],
      dir,
    )
    if (result.error || result.status !== 0) {
      const why = result.error?.message ?? `exit ${result.status}: ${lastLine(result.stderr)}`
      opts.log(`Plugin dependency pre-install failed in ${dir} (${why}); OpenCode will install it itself`)
      outcomes.push({ dir, status: "failed" })
      continue
    }
    opts.log(`Pre-installed ${spec} in ${dir} (${((Date.now() - started) / 1000).toFixed(1)}s)`)
    outcomes.push({ dir, status: "installed" })
  }
  return outcomes
}

// ── Helpers ──────────────────────────────────────────────────

/** OpenCode's version from `opencode --version`, or null if it is not a release version. */
function opencodeVersion(run: Runner, cwd: string): string | null {
  const result = run("opencode", ["--version"], cwd)
  const version = result.status === 0 ? result.stdout.trim() : ""
  return /^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version) ? version : null
}

function flag(value: string | undefined): boolean {
  return value?.toLowerCase() === "true" || value === "1"
}

function gitToplevel(dir: string): string | null {
  const result = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd: dir, encoding: "utf-8" })
  return result.status === 0 ? realpath(resolve(result.stdout.trim())) : null
}

function realpath(path: string): string {
  try {
    return realpathSync(path)
  } catch {
    return path
  }
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

function readJson(path: string): any {
  try {
    return JSON.parse(readFileSync(path, "utf-8"))
  } catch {
    return null
  }
}

function lastLine(text: string): string {
  const lines = text.trim().split("\n")
  return (lines[lines.length - 1] ?? "").slice(0, 200)
}
