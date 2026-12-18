import { describe, expect, test } from "bun:test"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { loadFixtureAnswers } from "../answers.ts"

function answersFile(body: string): string {
  const path = join(mkdtempSync(join(tmpdir(), "eval-answers-")), "answers.yaml")
  writeFileSync(path, body)
  return path
}

describe("loadFixtureAnswers", () => {
  const entry = '- match: "commit"\n  action: reply\n  labels: [["Approve and commit"]]\n'

  test("reads a bare list", () => {
    const patterns = loadFixtureAnswers(answersFile(entry))
    expect(patterns).toHaveLength(1)
    expect(patterns[0].answer("commit?", { vars: {} })).toEqual({ action: "reply", labels: [["Approve and commit"]] })
  })

  test("reads a patterns: list", () => {
    const body = "patterns:\n" + entry.replace(/^/gm, "  ")
    expect(loadFixtureAnswers(answersFile(body))).toHaveLength(1)
  })

  test("reads an empty patterns list or an empty file as none", () => {
    expect(loadFixtureAnswers(answersFile("patterns: []\n"))).toEqual([])
    expect(loadFixtureAnswers(answersFile("# nothing\n"))).toEqual([])
  })

  test("rejects anything else", () => {
    expect(() => loadFixtureAnswers(answersFile("patterns: nope\n"))).toThrow()
  })

  test("the finale fixtures' answers load", () => {
    const path = join(import.meta.dir, "../../.eval/uf-pipeline/fixtures/finale-ci-watch/answers.yaml")
    expect(loadFixtureAnswers(path).length).toBeGreaterThan(0)
  })
})
