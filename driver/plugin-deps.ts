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

import { detectOpencodeVersion, type OpencodeVersionInfo, type Runner } from "./opencode-version.js"

export type { Runner, RunResult } from "./opencode-version.js"

// ── OpenCode v2 install behavior (observed on opencode-ai 2.6.6) ──
//
// The header above describes v1. On v2 (observed with
// `plugins: [{ "package": "@opencode/plugin@2.6.6" }]` in
// $XDG_CONFIG_HOME/opencode/opencode.json):
//
// - The plugin package is `@opencode/plugin`, not `@opencode-ai/plugin`.
// - The install is LAZY: it fires during the location boot, about a
//   second after the server logs "location services booted", which lands
//   roughly 10s+ after the `server listening on` line and is
//   network-bound (observed listening-to-install gaps of ~10s and ~62s,
//   with one boot still booting past 120s).
// - Installs land in the CACHE dir, never the config dir:
//   $XDG_CACHE_HOME/opencode/npm/<spec>/<epoch-ms>/ — for a pinned spec
//   the segment is `@opencode/plugin@2.6.6`, unpinned it is
//   `@opencode/plugin@latest`. The epoch dir holds package.json (the
//   resolved dependency, e.g. `{"dependencies":{"@opencode/plugin":"2.6.6"}}`),
//   a lockfileVersion-3 package-lock.json, and node_modules/ whose
//   npm-looking packages are @opencode/ai's own auth deps (@aws-sdk,
//   google-auth-library, cacache) — the optional peers (@opentui,
//   solid-js, react) are not fetched. The config dir is never touched by
//   installs; it keeps only files that were written to it.
// - Pinning is load-bearing: an unpinned `@opencode/plugin` resolves to
//   the registry latest — 2.7.0 on a 2.6.6 server — while the pinned
//   `@opencode/plugin@2.6.6` resolves to exactly 2.6.6. This is why
//   task 5.2 installs `@opencode/plugin@<server version>`.
// - `OPENCODE_CONFIG_CONTENT` is honored: its JSON shows up verbatim as
//   a path-less `document` layer in GET /api/config's layer list (after
//   the on-disk layers), and the server never writes it to disk — no
//   config file materializes anywhere for it.

/** The package OpenCode v1 installs into each config directory. */
export const PLUGIN_PACKAGE = "@opencode-ai/plugin"

/** The package OpenCode v2 installs for its server (observed on 2.6.6; see the notes above). */
export const PLUGIN_PACKAGE_V2 = "@opencode/plugin"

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
 *
 * @param pluginPackage - The plugin package the running server's
 *   version installs (v1's by default, matching OpenCode's own check).
 */
export function needsInstall(dir: string, pluginPackage: string = PLUGIN_PACKAGE): boolean {
  if (!existsSync(join(dir, "node_modules"))) return true
  const pkg = readJson(join(dir, "package.json"))
  const root = readJson(join(dir, "package-lock.json"))?.packages?.[""] ?? {}
  const locked = new Set(DEP_FIELDS.flatMap((field) => Object.keys(root[field] ?? {})))
  const declared = [...DEP_FIELDS.flatMap((field) => Object.keys(pkg?.[field] ?? {})), pluginPackage]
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
  // Probe with the v1 package first: when every directory is satisfied
  // there is nothing to install and no version to know, so the probe
  // never runs (and a satisfied tree stays probe-free).
  const initial = dirs.filter((dir) => needsInstall(dir))
  if (initial.length === 0) return dirs.map((dir) => ({ dir, status: "present" as const }))

  let version: OpencodeVersionInfo
  try {
    version = detectOpencodeVersion(run, opts.projectDir)
  } catch (err) {
    // A version we cannot map means we cannot know which plugin
    // package — or version — to install. Best-effort contract
    // (DRV-FR-008): log it and let OpenCode install it itself.
    opts.log(`Plugin dependency pre-install skipped: ${(err as Error).message}`)
    return [
      ...dirs.filter((dir) => !initial.includes(dir)).map((dir) => ({ dir, status: "present" as const })),
      ...initial.map((dir) => ({ dir, status: "failed" as const })),
    ]
  }

  // The plugin package is a property of the server's major (DRV-FR-008):
  // v1 installs @opencode-ai/plugin, v2 installs @opencode/plugin.
  const pluginPackage = version.major === 2 ? PLUGIN_PACKAGE_V2 : PLUGIN_PACKAGE
  const spec = `${pluginPackage}@${version.version}`
  // The skip check mirrors OpenCode's for the package the running
  // server installs; re-check now that the version is known.
  const pending = dirs.filter((dir) => needsInstall(dir, pluginPackage))
  const outcomes: PreinstallOutcome[] = dirs
    .filter((dir) => !pending.includes(dir))
    .map((dir) => ({ dir, status: "present" as const }))
  if (pending.length === 0) return outcomes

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
