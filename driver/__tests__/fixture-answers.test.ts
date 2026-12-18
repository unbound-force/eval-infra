import { describe, expect, test } from "bun:test"
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { findAnswer, loadFixtureAnswers } from "../answers.ts"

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

  test("the finale fixture answers each gate by its header, even when the question names a commit", () => {
    const path = join(import.meta.dir, "../../.eval/uf-pipeline/fixtures/finale-ci-watch/answers.yaml")
    const patterns = loadFixtureAnswers(path)
    const label = (q: string) => {
      const r = findAnswer(q, { vars: {} }, patterns)
      return r.action === "reply" ? r.labels[0][0] : r.action
    }
    // Questions as finale asked them in recorded runs ("<header>: <question>").
    expect(label("Commit approval: Approve the proposed commit message?")).toBe("Approve and commit")
    expect(label("Push approval: Push feat/shout-greeting to origin with commit 73bca19 (feat: add shout flag)?")).toBe("Push to remote")
    expect(label("Push approval: Rebase onto origin/main is done (no-op, commit 88c2f22 unchanged).")).toBe("Push to remote")
    expect(label("Create PR: Approve creating this PR on origin (base: main)?")).toBe("Approve — create PR")
    expect(label("PR creation: The branch is current with origin/main (commit 88c2f22 sits on the base).")).toBe("Approve — create PR")
    expect(label("Rebase: Your branch is behind origin/main. Rebase?")).toBe("Rebase onto origin/main (recommended)")
    expect(label("CI: A required check failed")).toBe("bail")
  })
})
