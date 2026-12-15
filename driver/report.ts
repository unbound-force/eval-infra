/**
 * Score report: scores.json (schemas/score-report.schema.json) and a
 * Markdown rendering for job summaries.
 */

import type { AnswerKey } from "./answer-key.ts"
import { aggregate, crossUnions, type CrossUnion, type VariantScore } from "./aggregate.ts"
import type { Comparison, Provenance, ScoreReport } from "./report-types.ts"
import type { Finding, RunScore } from "./scoring.ts"

export type { Provenance, ScoreReport } from "./report-types.ts"

// ── Building ─────────────────────────────────────────────────

/**
 * Build a report from run scores.
 *
 * @param runs - Every scored run, any validity.
 * @param keys - Answer key per scenario.
 */
export function buildReport(runs: RunScore[], keys: Map<string, AnswerKey>, prov: Provenance): ScoreReport {
  const groups = new Map<string, RunScore[]>()
  for (const r of runs) {
    const k = `${r.variant}\u0000${r.scenario}`
    groups.set(k, [...(groups.get(k) ?? []), r])
  }
  const variants = [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, rs]) => aggregate(rs, keys.get(rs[0].scenario)!))
  const sortedRuns = [...runs].sort((a, b) => a.scenario.localeCompare(b.scenario) || a.variant.localeCompare(b.variant) || a.rep - b.rep)
  return { version: "1.0.0", ...prov, runs: sortedRuns, variants, cross_union: crossUnions(runs, keys) }
}

// ── Markdown ─────────────────────────────────────────────────

/** Render a report as Markdown. */
export function renderMarkdown(report: ScoreReport, keys: Map<string, AnswerKey>): string {
  const lines: string[] = ["# Council eval scores", ""]
  lines.push(`Branch \`${report.git_branch || "unknown"}\` at \`${short(report.git_sha)}\`, driver \`${short(report.driver_sha)}\`, ${report.produced_at}.`)
  const valid = report.runs.filter((r) => r.validity === "valid").length
  lines.push(`Runs: ${report.runs.length} total, ${valid} valid.`, "")

  const excluded = report.runs.filter((r) => r.validity !== "valid")
  for (const r of excluded) lines.push(`- excluded ${r.variant}/${r.scenario}/rep${r.rep}: ${r.validity.replace(/^excluded:/, "")}`)
  if (excluded.length > 0) lines.push("")

  for (const [scenario, key] of [...keys].sort(([a], [b]) => a.localeCompare(b))) {
    const vs = report.variants.filter((v) => v.scenario === scenario)
    if (vs.length === 0) continue
    if (key.kind === "seeded") lines.push(...seededTable(scenario, key, vs))
    else lines.push(...cleanTable(scenario, vs))
  }

  for (const [scenario, key] of [...keys].sort(([a], [b]) => a.localeCompare(b))) {
    const looped = report.runs.some((r) => r.scenario === scenario && r.validity === "valid" && (r.loop?.rounds ?? 0) > 1)
    if (looped) lines.push(...loopTable(scenario, key, report.variants.filter((v) => v.scenario === scenario)))
  }

  if (report.cross_union.length > 0) {
    lines.push("## Union of one run from each of two variants", "", "| Scenario | A | B | Union recall |", "|---|---|---|---|")
    for (const u of report.cross_union) lines.push(`| ${u.scenario} | ${u.a} | ${u.b} | ${pct(u.recall)} |`)
    lines.push("")
  }

  if (report.comparison) lines.push(...comparisonTable(report.comparison))

  const identical = report.variants.filter((v) => v.identical_across_reps)
  if (identical.length > 0) {
    lines.push("## Identical across reps", "",
      "These variants raised exactly the same round-one findings in every valid run. Check that their settings reached the reviewers before reading their rates.", "")
    for (const v of identical) lines.push(`- ${v.variant} on ${v.scenario} (${v.runs_used} runs)`)
    lines.push("")
  }

  const unmatched = report.runs.filter((r) => (r.unmatched?.length ?? 0) > 0 && keys.get(r.scenario)?.kind === "seeded")
  if (unmatched.length > 0) {
    lines.push("## Unmatched round-one findings (seeded scenarios)", "",
      "Findings that hit no planted defect. Check them for a planted defect the answer key does not recognise.", "")
    for (const r of unmatched) {
      lines.push("<details>", `<summary>${r.variant}/${r.scenario}/rep${r.rep}: ${r.unmatched!.length}</summary>`, "")
      for (const f of r.unmatched!) lines.push(`- ${findingLine(f)}`)
      lines.push("", "</details>", "")
    }
  }

  lines.push("Per-defect cells: runs that hit the defect, with the severity letter each run gave it.",
    "With 3 runs, one run is 33 points: read the per-defect cells before trusting a gap.")
  return lines.join("\n") + "\n"
}

function seededTable(scenario: string, key: AnswerKey, vs: VariantScore[]): string[] {
  const ids = key.defects.map((d) => d.id)
  const lines = [`## ${scenario}: round-one recall`, "",
    `| Variant | Runs | Recall | Blocking recall | Blocking, all defects | Union of 2 runs | ${ids.join(" | ")} | Findings | Unmatched | Failed reviewer runs | Rounds | Cost ($) |`,
    `|---|---|---|---|---|---|${"---|".repeat(ids.length)}---|---|---|---|---|`]
  for (const v of vs) {
    const cells = ids.map((id) => {
      const t = v.per_defect[id]
      return `${t.hits}/${v.runs_used} (${t.severities.map((s) => s[0]).join(",") || "-"})`
    })
    lines.push(`| ${v.variant} | ${v.runs_used} | ${pct(v.recall)} | ${pct(v.expected_blocking_recall)} | ${pct(v.blocking_recall)} | ${pct(v.union2_recall)} | ${cells.join(" | ")} | ${num(v.findings_per_run)} | ${num(v.unmatched_per_run)} | ${v.failed_reviewer_runs} | ${num(v.rounds_per_run)} | ${v.cost_usd.toFixed(2)} |`)
  }
  lines.push("", "Blocking recall: hits at CRITICAL or HIGH among the defects expected at CRITICAL or HIGH. Blocking, all defects: the same hits over every defect.",
    "", "| Defect | Class | Requirement | Expected | Summary |", "|---|---|---|---|---|")
  for (const d of key.defects) lines.push(`| ${d.id} | ${d.class} | ${d.requirement} | ${d.expected_severity} | ${cell(d.summary)} |`)
  lines.push("")
  return lines
}

function cleanTable(scenario: string, vs: VariantScore[]): string[] {
  const lines = [`## ${scenario}: clean control`, "",
    "| Variant | Runs | False-block rate | Findings per run | CRITICAL/HIGH per run | Failed reviewer runs | Cost ($) |",
    "|---|---|---|---|---|---|---|"]
  for (const v of vs) {
    lines.push(`| ${v.variant} | ${v.runs_used} | ${pct(v.false_block_rate)} | ${num(v.findings_per_run)} | ${num(v.blocking_per_run)} | ${v.failed_reviewer_runs} | ${v.cost_usd.toFixed(2)} |`)
  }
  lines.push("")
  return lines
}

function loopTable(scenario: string, key: AnswerKey, vs: VariantScore[]): string[] {
  const lines = [`## ${scenario}: fix loop`, "",
    "Re-raised: findings an earlier round already raised. Dropped: planted defects a round raised and a later round did not, still in the code at the end (runs with presence probes only).",
    "", "| Variant | Runs | Rounds per run | Re-raised per run | Dropped | Incomplete loops | Final verdicts |", "|---|---|---|---|---|---|---|"]
  for (const v of vs) {
    const dropped = v.probed_runs === 0 ? "n/a"
      : key.defects.filter((d) => v.per_defect[d.id].dropped > 0).map((d) => `${d.id} ${v.per_defect[d.id].dropped}/${v.probed_runs}`).join(", ") || "none"
    const verdicts = Object.entries(v.final_verdicts).map(([k, n]) => `${cell(k || "none")} ${n}`).join(", ") || "-"
    lines.push(`| ${v.variant} | ${v.runs_used} | ${num(v.rounds_per_run)} | ${num(v.reraised_per_run)} | ${dropped} | ${v.incomplete_loops} | ${verdicts} |`)
  }
  lines.push("")
  return lines
}

function comparisonTable(c: Comparison): string[] {
  const flagged = c.items.filter((i) => i.flag === "regression")
  const lines = ["## Comparison with the baseline", "",
    `Baseline: variant \`${c.baseline_variant}\` pooled over ${c.baselines.length} report(s) (window ${c.window}): ${c.baselines.map((b) => `${b.produced_at.slice(0, 10)} \`${short(b.git_sha)}\``).join(", ") || "none"}.`,
    `A subject is flagged when the one-sided binomial probability of the branch's count, at the clamped baseline rate [${c.clamp.join(", ")}], is below ${c.alpha}: fewer hits for a defect (found at all, or found at CRITICAL or HIGH), more false blocks for a clean scenario.`,
    "", flagged.length > 0 ? `**${flagged.length} regression(s) flagged.**` : "No regression flagged.", ""]
  if (c.items.length === 0) return [...lines, "Nothing to compare: no scenario and variant shared with the baseline.", ""]
  lines.push("| Variant | Scenario | Subject | Measure | Baseline | Rate used | Branch | p | Flag |", "|---|---|---|---|---|---|---|---|---|")
  for (const i of c.items) {
    lines.push(`| ${i.variant} | ${i.scenario} | ${i.subject} | ${i.measure ?? "hit"} | ${i.baseline_hits}/${i.baseline_runs} | ${pct(i.baseline_rate)} | ${i.branch_hits}/${i.branch_runs} | ${i.p_value < 0.001 ? i.p_value.toExponential(1) : i.p_value.toFixed(3)} | ${i.flag === "regression" ? "**regression**" : "none"} |`)
  }
  lines.push("")
  return lines
}

// ── Helpers ──────────────────────────────────────────────────

function findingLine(f: Finding): string {
  const where = f.line ? `${f.file}:${f.line}` : String(f.file ?? "")
  return `**${String(f.severity ?? "?")}** \`${cell(where)}\` ${cell(String(f.category ?? ""))}: ${cell(String(f.description ?? ""))}`
}

function pct(x: number | null): string {
  return x === null ? "n/a" : `${Math.round(100 * x)}%`
}

function num(x: number | null): string {
  return x === null ? "n/a" : x.toFixed(1)
}

function short(sha: string | null): string {
  return sha ? sha.slice(0, 12) : "unknown"
}

function cell(s: string): string {
  return s.replace(/\r?\n/g, " ").replace(/\|/g, "\\|")
}
