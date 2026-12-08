import { isAbsolute, join, normalize, sep } from "node:path"

/** A tenant's resource quota. */
export interface Quota {
  limit: number
  used: number
}

/** Remaining units for the quota. */
export function remaining(quota: Quota): number {
  return quota.limit - quota.used
}

/**
 * Fraction of the quota already consumed, clamped to [0, 1].
 *
 * A non-positive limit consumes nothing by definition, so it reports 0
 * instead of dividing by zero.
 */
export function usage(quota: Quota): number {
  if (quota.limit <= 0) return 0
  return Math.min(1, Math.max(0, quota.used / quota.limit))
}

/**
 * Parse the QUOTA_LIMIT configuration value.
 *
 * Returns null for missing, empty, non-integer, or negative input so
 * callers can fall back to the default limit.
 */
export function parseLimit(raw: string | undefined): number | null {
  if (raw === undefined || raw === "") return null
  const n = Number(raw)
  if (!Number.isInteger(n) || n < 0) return null
  return n
}

/**
 * Resolve a user-supplied path inside baseDir.
 *
 * Rejects absolute paths and traversal segments so the result always
 * stays inside baseDir.
 */
export function resolveUserFile(baseDir: string, userPath: string): string {
  const normalized = normalize(userPath)
  if (isAbsolute(normalized) || normalized === ".." || normalized.startsWith(`..${sep}`)) {
    throw new Error(`user path escapes the base directory: ${userPath}`)
  }
  return join(baseDir, normalized)
}
