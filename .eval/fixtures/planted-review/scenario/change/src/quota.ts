import { join } from "node:path"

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
 * Parse the QUOTA_LIMIT configuration value.
 *
 * Returns null for missing or empty input so callers can fall back to
 * the default limit.
 */
export function parseLimit(raw: string | undefined): number | null {
  if (raw === undefined || raw === "") return null
  const n = Number(raw)
  if (!Number.isInteger(n)) return null
  return n
}

/**
 * Resolve a user-supplied path inside baseDir.
 */
export function resolveUserFile(baseDir: string, userPath: string): string {
  return join(baseDir, userPath)
}
