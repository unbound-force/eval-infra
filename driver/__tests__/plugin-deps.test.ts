/**
 * Unit tests for plugin-deps.ts.
 *
 * Tests cover:
 * - configDirectories() listing the directories OpenCode installs its
 *   plugin dependency into, in OpenCode's order
 * - needsInstall() mirroring OpenCode's skip check
 * - preinstallPluginDeps() running npm only where OpenCode would
 *   install, pinning OpenCode's version, and never failing the run
 */

import { afterEach, describe, expect, test } from "bun:test"
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { configDirectories, needsInstall, PLUGIN_PACKAGE, preinstallPluginDeps, type Runner } from "../plugin-deps.ts"

const dirs: string[] = []

function tempDir(prefix: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** A git repo with `.opencode` at its root and in `sub/`, and a project dir `sub/project`. */
function repo(): { root: string; project: string } {
  const root = tempDir("eval-plugin-deps-repo-")
  spawnSync("git", ["init", "-q"], { cwd: root })
  mkdirSync(join(root, ".opencode"))
  mkdirSync(join(root, "sub", ".opencode"), { recursive: true })
  mkdirSync(join(root, "sub", "project"))
  return { root, project: join(root, "sub", "project") }
}

/** Mark `dir` as satisfying OpenCode's skip check. */
function satisfy(dir: string, deps: Record<string, string> = {}): void {
  mkdirSync(join(dir, "node_modules"), { recursive: true })
  const all = { [PLUGIN_PACKAGE]: "1.0.0", ...deps }
  writeFileSync(join(dir, "package.json"), JSON.stringify({ dependencies: all }))
  writeFileSync(join(dir, "package-lock.json"), JSON.stringify({ packages: { "": { dependencies: all } } }))
}

/** A runner that records calls, reports `version` for opencode, and "installs" for npm. */
function fakeRunner(version = "1.18.11", npmStatus = 0): { run: Runner; calls: string[][] } {
  const calls: string[][] = []
  const run: Runner = (cmd, args) => {
    calls.push([cmd, ...args])
    if (cmd === "opencode") return { status: 0, stdout: `${version}\n`, stderr: "" }
    if (npmStatus !== 0) return { status: npmStatus, stdout: "", stderr: "npm ERR! first\nnpm ERR! last line\n" }
    satisfy(args[args.indexOf("--prefix") + 1])
    return { status: 0, stdout: "", stderr: "" }
  }
  return { run, calls }
}

describe("configDirectories", () => {
  test("lists the global dir, then .opencode dirs from the project up to the git root", () => {
    const { root, project } = repo()
    const home = tempDir("eval-plugin-deps-home-")
    expect(configDirectories(project, {}, home)).toEqual([
      join(home, ".config", "opencode"),
      join(root, "sub", ".opencode"),
      join(root, ".opencode"),
    ])
  })

  test("honours XDG_CONFIG_HOME, ~/.opencode and OPENCODE_CONFIG_DIR", () => {
    const { root, project } = repo()
    const home = tempDir("eval-plugin-deps-home-")
    mkdirSync(join(home, ".opencode"))
    const env = { XDG_CONFIG_HOME: join(home, "xdg"), OPENCODE_CONFIG_DIR: join(home, "extra") }
    expect(configDirectories(project, env, home)).toEqual([
      join(home, "xdg", "opencode"),
      join(root, "sub", ".opencode"),
      join(root, ".opencode"),
      join(home, ".opencode"),
      join(home, "extra"),
    ])
  })

  test("skips project directories when OPENCODE_DISABLE_PROJECT_CONFIG is set", () => {
    const { project } = repo()
    const home = tempDir("eval-plugin-deps-home-")
    expect(configDirectories(project, { OPENCODE_DISABLE_PROJECT_CONFIG: "true" }, home)).toEqual([
      join(home, ".config", "opencode"),
    ])
  })

  test("does not look above the git root", () => {
    const outer = tempDir("eval-plugin-deps-outer-")
    mkdirSync(join(outer, ".opencode"))
    const root = join(outer, "repo")
    mkdirSync(root)
    spawnSync("git", ["init", "-q"], { cwd: root })
    const home = tempDir("eval-plugin-deps-home-")
    expect(configDirectories(root, {}, home)).toEqual([join(home, ".config", "opencode")])
  })
})

describe("needsInstall", () => {
  test("is true without node_modules", () => {
    expect(needsInstall(tempDir("eval-plugin-deps-dir-"))).toBe(true)
  })

  test("is false when the lock covers every declared dependency and the plugin", () => {
    const dir = tempDir("eval-plugin-deps-dir-")
    satisfy(dir, { zod: "4.0.0" })
    expect(needsInstall(dir)).toBe(false)
  })

  test("is true when package.json declares a dependency the lock lacks", () => {
    const dir = tempDir("eval-plugin-deps-dir-")
    satisfy(dir)
    writeFileSync(join(dir, "package.json"), JSON.stringify({ devDependencies: { vitest: "5.0.3" } }))
    expect(needsInstall(dir)).toBe(true)
  })

  test("is true when the lock does not hold the plugin", () => {
    const dir = tempDir("eval-plugin-deps-dir-")
    mkdirSync(join(dir, "node_modules"))
    expect(needsInstall(dir)).toBe(true)
  })
})

describe("preinstallPluginDeps", () => {
  test("installs OpenCode's version into each directory that needs it", () => {
    const { root, project } = repo()
    const home = tempDir("eval-plugin-deps-home-")
    satisfy(join(root, ".opencode"))
    const { run, calls } = fakeRunner("1.18.11")
    const logs: string[] = []

    const outcomes = preinstallPluginDeps({ projectDir: project, log: (m) => logs.push(m), env: {}, home, run })

    const global = join(home, ".config", "opencode")
    expect(outcomes).toEqual([
      { dir: join(root, ".opencode"), status: "present" },
      { dir: global, status: "installed" },
      { dir: join(root, "sub", ".opencode"), status: "installed" },
    ])
    expect(calls[0]).toEqual(["opencode", "--version"])
    expect(calls.slice(1)).toEqual(
      [global, join(root, "sub", ".opencode")].map((dir) => [
        "npm", "install", "--prefix", dir, "--save-exact", "--ignore-scripts", "--no-audit", "--no-fund",
        `${PLUGIN_PACKAGE}@1.18.11`,
      ]),
    )
    expect(logs.filter((l) => l.startsWith(`Pre-installed ${PLUGIN_PACKAGE}@1.18.11 in `))).toHaveLength(2)
  })

  test("creates a missing global config dir and package.json so npm installs there", () => {
    const home = tempDir("eval-plugin-deps-home-")
    const project = tempDir("eval-plugin-deps-project-")
    const seen: string[] = []
    const { run } = fakeRunner()
    const recording: Runner = (cmd, args, cwd) => {
      if (cmd === "npm") seen.push(readFileSync(join(cwd, "package.json"), "utf-8"))
      return run(cmd, args, cwd)
    }

    preinstallPluginDeps({ projectDir: project, log: () => {}, env: { OPENCODE_DISABLE_PROJECT_CONFIG: "1" }, home, run: recording })

    expect(seen).toEqual(["{}\n"])
  })

  test("runs nothing when every directory is satisfied", () => {
    const home = tempDir("eval-plugin-deps-home-")
    const project = tempDir("eval-plugin-deps-project-")
    satisfy(join(home, ".config", "opencode"))
    const { run, calls } = fakeRunner()

    const outcomes = preinstallPluginDeps({ projectDir: project, log: () => {}, env: { OPENCODE_DISABLE_PROJECT_CONFIG: "1" }, home, run })

    expect(calls).toEqual([])
    expect(outcomes).toEqual([{ dir: join(home, ".config", "opencode"), status: "present" }])
  })

  test("installs the unversioned package when OpenCode reports no release version", () => {
    const home = tempDir("eval-plugin-deps-home-")
    const project = tempDir("eval-plugin-deps-project-")
    const { run, calls } = fakeRunner("local")

    preinstallPluginDeps({ projectDir: project, log: () => {}, env: { OPENCODE_DISABLE_PROJECT_CONFIG: "1" }, home, run })

    expect(calls[1].at(-1)).toBe(PLUGIN_PACKAGE)
  })

  test("logs a failed npm install and carries on", () => {
    const home = tempDir("eval-plugin-deps-home-")
    const project = tempDir("eval-plugin-deps-project-")
    const { run } = fakeRunner("1.18.11", 1)
    const logs: string[] = []

    const outcomes = preinstallPluginDeps({ projectDir: project, log: (m) => logs.push(m), env: { OPENCODE_DISABLE_PROJECT_CONFIG: "1" }, home, run })

    expect(outcomes).toEqual([{ dir: join(home, ".config", "opencode"), status: "failed" }])
    expect(logs).toEqual([
      `Plugin dependency pre-install failed in ${join(home, ".config", "opencode")} (exit 1: npm ERR! last line); OpenCode will install it itself`,
    ])
  })

  test("logs npm missing from PATH and carries on", () => {
    const home = tempDir("eval-plugin-deps-home-")
    const project = tempDir("eval-plugin-deps-project-")
    const run: Runner = (cmd) =>
      cmd === "opencode"
        ? { status: 0, stdout: "1.18.11\n", stderr: "" }
        : { status: null, stdout: "", stderr: "", error: new Error("spawnSync npm ENOENT") }
    const logs: string[] = []

    const outcomes = preinstallPluginDeps({ projectDir: project, log: (m) => logs.push(m), env: { OPENCODE_DISABLE_PROJECT_CONFIG: "1" }, home, run })

    expect(outcomes.map((o) => o.status)).toEqual(["failed"])
    expect(logs[0]).toContain("(spawnSync npm ENOENT)")
  })

  test("with real npm, leaves a directory OpenCode's check accepts", () => {
    if (spawnSync("npm", ["--version"]).status !== 0) return
    const home = tempDir("eval-plugin-deps-home-")
    const project = tempDir("eval-plugin-deps-project-")
    // A local package stands in for the registry, so the test needs no network.
    const pkg = tempDir("eval-plugin-deps-pkg-")
    writeFileSync(join(pkg, "package.json"), JSON.stringify({ name: PLUGIN_PACKAGE, version: "0.0.0" }))
    const real: Runner = (cmd, args, cwd) => {
      if (cmd === "opencode") return { status: 1, stdout: "", stderr: "" }
      const r = spawnSync(cmd, [...args.slice(0, -1), pkg], { cwd, encoding: "utf-8" })
      return { status: r.status, stdout: r.stdout, stderr: r.stderr, error: r.error }
    }

    const outcomes = preinstallPluginDeps({ projectDir: project, log: () => {}, env: { OPENCODE_DISABLE_PROJECT_CONFIG: "1" }, home, run: real })

    const dir = join(home, ".config", "opencode")
    expect(outcomes).toEqual([{ dir, status: "installed" }])
    expect(existsSync(join(dir, "node_modules", PLUGIN_PACKAGE))).toBe(true)
    expect(needsInstall(dir)).toBe(false)
  })
})
