import { expect, test } from "bun:test"

import { inlineConfig } from "../opencode-driver.ts"

test("inlineConfig passes a profile's override to the server, nothing when unset", () => {
  expect(inlineConfig(undefined)).toBeUndefined()
  expect(inlineConfig("")).toBeUndefined()
  expect(inlineConfig('{"agent":{"divisor-guard":{"temperature":0.7}}}')).toEqual({ agent: { "divisor-guard": { temperature: 0.7 } } })
  expect(() => inlineConfig("[]")).toThrow("must hold a JSON object")
  expect(() => inlineConfig("{")).toThrow()
})
