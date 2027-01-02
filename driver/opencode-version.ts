/**
 * OpenCode major-version detection, shared by the driver and the
 * plugin pre-install.
 *
 * Which protocol the driver must speak is a property of the binary it
 * will run, decided before any server starts (DRV-FR-001): a v1 SDK
 * start against a v2 binary dies at the readiness gate, and v1-era
 * routes answer 200 with an HTML shell on v2 (see
 * `driver/__tests__/fixtures/v2/old-path-*.json`), so probing the
 * server after startup cannot decide it either.
 */

// ── Types ────────────────────────────────────────────────────

/** Result of running a command. `error` is set when it could not start or timed out. */
export interface RunResult {
  status: number | null
  stdout: string
  stderr: string
  error?: Error
}

/** Runs a command; injectable for tests. */
export type Runner = (cmd: string, args: string[], cwd: string) => RunResult

/** The protocol generations this driver understands. */
export type OpencodeMajor = 1 | 2

/** A mapped OpenCode release: its full version and its protocol major. */
export interface OpencodeVersionInfo {
  major: OpencodeMajor
  version: string
}

// ── Parsing ──────────────────────────────────────────────────

/**
 * The release version an `opencode --version` output reports, or null
 * when the output is not a release version.
 *
 * v1 binaries print the bare version ("1.18.11"); the 2.x CLI prints
 * it prefixed ("opencode v2.6.6" — observed on @opencode/cli 2.6.6
 * and 2.6.7). Both prefix forms are stripped before the check, and
 * anything else still fails closed.
 */
export function parseReleaseVersion(output: string): string | null {
  const version = output
    .trim()
    .replace(/^opencode\s+v/i, "")
    .replace(/^v/i, "")
  return /^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version) ? version : null
}

/**
 * The protocol major a release version maps to: 1 or 2, or null for
 * any other major. Unsupported majors are a version we can read but
 * not map, which fails closed like an unreadable one.
 */
export function majorFromVersion(version: string): OpencodeMajor | null {
  const match = /^(\d+)\./.exec(version)
  if (!match) return null
  return match[1] === "1" || match[1] === "2" ? (Number(match[1]) as OpencodeMajor) : null
}

// ── Detection ────────────────────────────────────────────────

/** Longest raw version output an error quotes (DRV-FR-001). */
const MAX_VERSION_EVIDENCE = 256

/**
 * Quote version output for an error message: JSON escaping handles
 * quotes and control characters atomically, applied to the first
 * MAX_VERSION_EVIDENCE characters so the quoted content stays bounded.
 */
function quoteBounded(text: string): string {
  return JSON.stringify(text.slice(0, MAX_VERSION_EVIDENCE))
}

/**
 * The OpenCode protocol a binary speaks, from its `--version`.
 *
 * @param run - Command runner; injectable for tests.
 * @param cwd - Directory the probe runs in.
 * @param binary - The binary the driver would launch (default: `opencode` from PATH).
 * @returns The mapped release version and its protocol major.
 * @throws Error naming the binary and its version output — escaped and
 *   truncated to 256 characters — when the version cannot be read or
 *   maps to neither major. Callers fail closed on this (DRV-FR-001).
 */
export function detectOpencodeVersion(
  run: Runner,
  cwd: string,
  binary = "opencode",
): OpencodeVersionInfo {
  const result = run(binary, ["--version"], cwd)
  // A non-zero exit reports everything it printed; a zero exit is the version.
  const reported = (result.status === 0 ? result.stdout : `${result.stdout}\n${result.stderr}`).trim()
  const spawnNote = result.error ? ` (probe failed: ${result.error.message})` : ""
  const version = parseReleaseVersion(result.status === 0 ? result.stdout : "")
  if (version === null) {
    throw new Error(
      `cannot determine the OpenCode version: binary "${binary}" --version in ${cwd} reported ${quoteBounded(reported)}${spawnNote}`,
    )
  }
  const major = majorFromVersion(version)
  if (major === null) {
    throw new Error(
      `unsupported OpenCode version: binary "${binary}" --version in ${cwd} reported ${quoteBounded(reported)}${spawnNote}`,
    )
  }
  return { major, version }
}
