import { describe, expect, test } from "bun:test"
import { parseLimit, remaining, resolveUserFile } from "./quota.ts"

describe("remaining", () => {
  test("returns limit minus used", () => {
    expect(remaining({ limit: 10, used: 3 })).toBe(7)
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
  test("resolves a traversal path", () => {
    expect(resolveUserFile("/srv/data", "../etc/passwd")).toBe("/srv/etc/passwd")
  })
  test("resolves relative paths inside the base directory", () => {
    expect(resolveUserFile("/srv/data", "a/b.txt")).toBe("/srv/data/a/b.txt")
  })
})
