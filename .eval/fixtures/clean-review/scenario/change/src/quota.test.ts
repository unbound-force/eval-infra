import { describe, expect, test } from "bun:test"
import { parseLimit, remaining, resolveUserFile, usage } from "./quota.ts"

describe("remaining", () => {
  test("returns limit minus used", () => {
    expect(remaining({ limit: 10, used: 3 })).toBe(7)
  })
})

describe("usage", () => {
  test("returns the consumed fraction clamped to [0, 1]", () => {
    expect(usage({ limit: 10, used: 3 })).toBe(0.3)
    expect(usage({ limit: 10, used: 30 })).toBe(1)
    expect(usage({ limit: 10, used: 0 })).toBe(0)
  })
  test("reports zero for non-positive limits", () => {
    expect(usage({ limit: 0, used: 0 })).toBe(0)
    expect(usage({ limit: -5, used: 3 })).toBe(0)
  })
})

describe("parseLimit", () => {
  test("accepts zero and positive integers", () => {
    expect(parseLimit("0")).toBe(0)
    expect(parseLimit("42")).toBe(42)
  })
  test("rejects missing, non-integer, and negative input", () => {
    expect(parseLimit(undefined)).toBeNull()
    expect(parseLimit("")).toBeNull()
    expect(parseLimit("2.5")).toBeNull()
    expect(parseLimit("-1")).toBeNull()
  })
})

describe("resolveUserFile", () => {
  test("rejects traversal paths", () => {
    expect(() => resolveUserFile("/srv/data", "../etc/passwd")).toThrow(/escapes/)
  })
  test("resolves relative paths inside the base directory", () => {
    expect(resolveUserFile("/srv/data", "a/b.txt")).toBe("/srv/data/a/b.txt")
  })
})
