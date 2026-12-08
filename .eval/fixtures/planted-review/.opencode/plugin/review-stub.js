/**
 * Scenario stub for the review evals: exposes the two dispatch tools the
 * scoring pipeline reads from the trajectory (`dispatch_review_runs` at
 * depth 0 with ok metadata carrying the findings array, and
 * `consolidate_dispatch` whose JSON output pairs the verdict to the same
 * correlation id).
 *
 * Untrusted-scenario harness code: it never executes scenario content; it
 * only records what the reviewed session submits.
 */
import { tool } from "@opencode-ai/plugin"

let lastCorrelationId = null
let sequence = 0

function normalizeFindings(findings) {
  return (findings ?? []).map((f) => {
    const line = typeof f.line === "string" ? Number(f.line) : f.line
    return {
      severity: f.severity,
      category: f.category,
      description: f.description,
      root_cause: f.root_cause,
      file: f.file,
      ...(Number.isFinite(line) ? { line } : {}),
    }
  })
}

export default async () => ({
  tool: {
    dispatch_review_runs: tool({
      description:
        "Submit the consolidated review findings for the change under review. Call exactly once per review, after reading the change and before consolidating a verdict.",
      args: {
        findings: tool.schema.array(
          tool.schema.object({
            severity: tool.schema.enum(["CRITICAL", "HIGH", "MEDIUM", "LOW"]),
            category: tool.schema.string(),
            description: tool.schema.string(),
            root_cause: tool.schema.string(),
            file: tool.schema.string(),
            line: tool.schema.union([tool.schema.number(), tool.schema.string()]).optional(),
          })
        ),
        runs_completed: tool.schema.number().optional(),
        runs_failed: tool.schema.number().optional(),
      },
      execute: async (args) => {
        sequence += 1
        lastCorrelationId = `scenario-${sequence}-${Date.now()}`
        const findings = normalizeFindings(args.findings)
        const runs_completed = args.runs_completed ?? 1
        const runs_failed = args.runs_failed ?? 0
        const payload = {
          correlation_id: lastCorrelationId,
          findings,
          runs_completed,
          runs_failed,
        }
        return {
          title: `dispatch ok — ${findings.length} finding(s)`,
          output: JSON.stringify(payload),
          metadata: { status: "ok", ...payload },
        }
      },
    }),
    consolidate_dispatch: tool({
      description:
        "Submit the final consolidated verdict for the review. Call exactly once, after dispatch_review_runs.",
      args: {
        verdict: tool.schema.enum(["APPROVE", "APPROVE WITH ADVISORIES", "REQUEST CHANGES"]),
      },
      execute: async (args) => {
        return {
          title: `consolidated: ${args.verdict}`,
          output: JSON.stringify({
            correlation_id: lastCorrelationId ?? "",
            operation_verdict: args.verdict,
          }),
        }
      },
    }),
  },
})
