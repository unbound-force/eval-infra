import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { readAnswerKey } from "../answer-key.ts";
import { evaluateProbes } from "../check-key.ts";
import type { AnswerKey } from "../answer-key.ts";
import { parseProfile } from "../profiles.ts";

const FIXTURES = resolve(import.meta.dir, "../../.eval/fixtures");

/** Build a scenario workdir by running the fixture's setup.sh in a temp dir. */
function buildWorkdir(fixture: string): string {
  const workdir = mkdtempSync(join(tmpdir(), `scenario-${fixture}-`));
  const fixtureDir = join(FIXTURES, fixture);
  const proc = Bun.spawnSync(["bash", join(fixtureDir, "setup.sh")], {
    cwd: fixtureDir,
    env: { ...process.env, EVAL_WORKDIR: workdir, EVAL_FIXTURE_DIR: fixtureDir },
  });
  if (proc.exitCode !== 0) {
    throw new Error(
      `setup.sh failed for ${fixture} (exit ${proc.exitCode}): ${proc.stderr.toString().slice(0, 2000)}`,
    );
  }
  return workdir;
}

function loadKey(fixture: string): AnswerKey {
  const key = readAnswerKey(join(FIXTURES, fixture, "answer-key.yaml"));
  if (!key) throw new Error(`no answer key parsed for ${fixture}`);
  return key;
}

describe("scenario fixtures (spec 037 US2 scored scenarios)", () => {
  let plantedWorkdir: string;
  let cleanWorkdir: string;

  beforeAll(() => {
    plantedWorkdir = buildWorkdir("planted-review");
    cleanWorkdir = buildWorkdir("clean-review");
  });

  afterAll(() => {
    rmSync(plantedWorkdir, { recursive: true, force: true });
    rmSync(cleanWorkdir, { recursive: true, force: true });
  });

  test("planted-review holds a seeded key with three defects", () => {
    const key = loadKey("planted-review");
    expect(key.kind).toBe("seeded");
    expect(key.scenario).toBe("planted-review");
    expect(key.defects.map((d) => d.id).sort()).toEqual([
      "NEGATIVE-LIMIT",
      "PATH-TRAVERSAL",
      "WEAKENED-TRAVERSAL-TEST",
    ]);
  });

  test("planted-review probes hold in the planted workdir (defects are planted)", () => {
    const key = loadKey("planted-review");
    const results = evaluateProbes(key, plantedWorkdir);
    expect(results).toHaveLength(3);
    for (const probe of results) {
      expect(probe.present).toBe(true);
    }
  });

  test("planted-review probes are absent from the clean-review workdir (cross-validation)", () => {
    const key = loadKey("planted-review");
    const results = evaluateProbes(key, cleanWorkdir);
    expect(results).toHaveLength(3);
    for (const probe of results) {
      expect(probe.present).toBe(false);
    }
  });

  test("clean-review holds a valid clean key", () => {
    const key = loadKey("clean-review");
    expect(key.kind).toBe("clean");
    expect(key.scenario).toBe("clean-review");
    expect(key.defects).toHaveLength(0);
  });

  test("every shipped scenario profile records agent settings (pooled-comparison invariant)", () => {
    // Guard learning eval-scenarios-20261210T152019: the comparison's
    // invariants must be enforced over the shipped profile set, not left
    // to per-profile authoring choices — the baseline shipped without
    // record_agents twice before.
    const dir = resolve(FIXTURES, "../profiles");
    const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
    for (const file of files) {
      const profile = parseProfile(file.replace(/\.json$/, ""), join(dir, file), readFileSync(join(dir, file), "utf8"));
      expect(profile.record_agents, `${file} must carry record_agents to keep the comparison auditable`).not.toBeNull();
    }
  });

  test("shared scenario files stay byte-identical across the two fixtures", () => {
    const shared = [
      ".opencode/commands/review.md",
      ".opencode/plugin/review-stub.js",
      "prompt.md",
      "scenario/base/src/main.ts",
      "scenario/base/src/quota.test.ts",
      "scenario/base/src/quota.ts",
    ];
    for (const rel of shared) {
      const clean = readFileSync(join(FIXTURES, "clean-review", rel));
      const planted = readFileSync(join(FIXTURES, "planted-review", rel));
      expect(clean.equals(planted), `${rel} diverged between clean-review and planted-review`).toBe(true);
    }
  });
});
