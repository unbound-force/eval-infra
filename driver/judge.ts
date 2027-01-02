/**
 * LLM-as-judge quality evaluator for eval fixtures.
 *
 * Parses rubric files (YAML frontmatter + markdown criteria sections),
 * constructs a judge prompt, invokes a model on the judge's own server
 * instance — started through the same version-selected path and spoken
 * to through the same transport as the driver (DRV-FR-007) — and
 * computes a weighted composite quality score.
 *
 * Design decisions:
 * - Single judge model call per fixture (simplicity; multi-judge with
 *   calibration deferred to future iteration per plan.md)
 * - Temperature 0.0 for deterministic scoring
 * - One retry on malformed JSON response (per spec edge case)
 * - Rubric weights are normalized if they don't sum to 1.0
 */

import { readFileSync } from "node:fs"
import { parse as parseYaml } from "yaml"

import {
  bareHost,
  defaultServerFactory,
  inlineConfig,
  isListening,
  probeRunner,
  sleep,
  transportFor,
  type DriverServerHandle,
} from "./opencode-driver.ts"
import { detectOpencodeVersion } from "./opencode-version.js"
import { collectTrajectory } from "./trajectory.ts"
import { withCwd } from "./workdir.ts"

// ── Types ────────────────────────────────────────────────────

/** Parsed rubric configuration from YAML frontmatter. */
export interface RubricConfig {
  rubric_version: string
  pass_threshold: number
  weights: Record<string, number>
}

/** Result of a judge evaluation. */
export interface JudgeResult {
  composite: number
  scores: Record<string, number>
  passed: boolean
  reasoning: string
}

/** Internal parsed rubric structure. */
export interface ParsedRubric {
  config: RubricConfig
  criteria: Record<string, string>
}

// ── Rubric parsing ───────────────────────────────────────────

/**
 * Parse a rubric markdown file into config and criteria.
 *
 * Expected format:
 * ```
 * ---
 * rubric_version: "1"
 * pass_threshold: 0.50
 * weights:
 *   completeness: 0.50
 *   correctness: 0.50
 * ---
 *
 * ## completeness
 * Description of what completeness means...
 *
 * ## correctness
 * Description of what correctness means...
 * ```
 *
 * @param content - Raw markdown content of the rubric file.
 * @returns Parsed rubric with config and criteria descriptions.
 * @throws Error if frontmatter is missing or malformed.
 */
export function parseRubric(content: string): ParsedRubric {
  // Extract YAML frontmatter between --- delimiters
  const frontmatterMatch = content.match(/^---\n([\s\S]*?)\n---/)
  if (!frontmatterMatch) {
    throw new Error("Rubric missing YAML frontmatter (expected --- delimiters)")
  }

  const config = parseYaml(frontmatterMatch[1]) as RubricConfig
  if (!config.rubric_version) {
    throw new Error("Rubric frontmatter missing rubric_version")
  }
  if (config.pass_threshold == null) {
    throw new Error("Rubric frontmatter missing pass_threshold")
  }
  if (!config.weights || typeof config.weights !== "object") {
    throw new Error("Rubric frontmatter missing or invalid weights")
  }

  // Parse markdown body — extract ## sections as criteria
  const body = content.slice(frontmatterMatch[0].length).trim()
  const criteria: Record<string, string> = {}

  // Split on ## headings and extract name → description
  const sections = body.split(/^## /m).filter(Boolean)
  for (const section of sections) {
    const newlineIdx = section.indexOf("\n")
    if (newlineIdx === -1) {
      // Section with heading only, no body
      const name = section.trim()
      if (name) criteria[name] = ""
      continue
    }
    const name = section.slice(0, newlineIdx).trim()
    const description = section.slice(newlineIdx + 1).trim()
    if (name) {
      criteria[name] = description
    }
  }

  return { config, criteria }
}

// ── Prompt construction ──────────────────────────────────────

/**
 * Build the judge prompt from criteria, transcript, and workdir diff.
 *
 * The prompt instructs the model to score each criterion on a 0.0-1.0 scale
 * and return structured JSON with scores and reasoning.
 */
export function buildJudgePrompt(
  criteria: Record<string, string>,
  transcript: string,
  workdirDiff: string,
): string {
  const criteriaSection = Object.entries(criteria)
    .map(([name, desc]) => `### ${name}\n${desc}`)
    .join("\n\n")

  return `You are an expert evaluator scoring an AI agent's performance.

## Scoring Criteria

${criteriaSection}

## Agent Transcript

<transcript>
${transcript.slice(0, 50_000)}
</transcript>

## Workdir Diff

<diff>
${workdirDiff.slice(0, 20_000)}
</diff>

## Instructions

Score each criterion on a scale from 0.0 to 1.0 where:
- 0.0 = completely failed
- 0.5 = partially met
- 1.0 = fully met

Return ONLY a JSON object with this exact structure (no markdown fencing, no extra text):
{
  "scores": {
    ${Object.keys(criteria).map((k) => `"${k}": <number 0.0-1.0>`).join(",\n    ")}
  },
  "reasoning": "<brief explanation of scores>"
}
`
}

// ── Model invocation ─────────────────────────────────────────

/** How long the judge waits for its prompt to complete. */
const JUDGE_TIMEOUT_MS = 120_000

/**
 * Call the judge model and parse the JSON response.
 *
 * Runs on its own server instance (ephemeral port), started through
 * the same version-selected factory and spoken to through the same
 * transport as the driver, so judging works wherever the driver works
 * (DRV-FR-007). Single-turn, no-tools invocation; the event stream —
 * busy then idle — is the completion signal on both protocols.
 * Retries once on malformed JSON per spec edge case (in judge()).
 *
 * @param prompt - The constructed judge prompt.
 * @param weights - Criterion weights for validation.
 * @param model - Model identifier (provider/model) to judge with.
 * @returns Map of criterion name → score (0.0-1.0).
 */
export async function callJudgeModel(
  prompt: string,
  weights: Record<string, number>,
  model: string,
): Promise<{ scores: Record<string, number>; reasoning: string }> {
  const projectDir = process.cwd()
  // The protocol is a property of the binary, decided before any
  // server starts — the same probe the driver's start() runs.
  const version = detectOpencodeVersion(probeRunner, projectDir)
  const server = await withCwd(projectDir, () =>
    defaultServerFactory({
      hostname: "127.0.0.1",
      port: 0, // Let the OS assign the port
      timeout: 30_000,
      config: inlineConfig(process.env.OPENCODE_CONFIG_CONTENT),
      major: version.major,
    }),
  )
  try {
    const transport = transportFor(server, version, projectDir)
    await transport.health()
    const sessionID = await transport.createSession("judge", false)

    // Subscribe before prompting: v2's prompt resolves when accepted,
    // v1's when the reply completes, so the event stream — busy then
    // idle — is the completion signal either way, the same rule the
    // driver's run loop uses.
    const sse = await transport.subscribeEvents()

    const timedOut = new Promise<never>((_, reject) =>
      setTimeout(
        () => reject(new Error(`Judge timed out after ${JUDGE_TIMEOUT_MS / 1000}s`)),
        JUDGE_TIMEOUT_MS,
      ).unref?.(),
    )

    // A failed prompt POST must fail the race fast instead of waiting
    // out the timeout. A successful send never settles this arm: on v2
    // the send resolves long before the reply completes, so completion
    // stays the event stream's to report.
    const sent = transport
      .sendPrompt({ sessionID, text: prompt, model })
      .then(
        () => new Promise<never>(() => {}),
        (err: unknown) => {
          throw err instanceof Error ? err : new Error(String(err))
        },
      )

    let seenBusy = false
    const completed = (async () => {
      for await (const raw of sse.stream) {
        const evt = transport.normalizeEvent(raw)
        if (!evt || (evt.sessionID && evt.sessionID !== sessionID)) continue
        // The judge never grants: a tool needing permission is rejected
        // so the model answers instead of hanging on an ask nothing
        // answers (v2 has no per-prompt tools switch).
        if (evt.kind === "permission-asked") {
          await transport.permissionReply(sessionID, evt.requestID, "reject")
          continue
        }
        if (evt.kind === "busy") {
          seenBusy = true
          continue
        }
        if (evt.kind === "idle" && seenBusy) return
        if (evt.kind === "session-error") {
          throw new Error(`Judge model error: ${evt.message}`)
        }
      }
    })()

    await Promise.race([completed, sent, timedOut])

    // The reply is the session's assistant text, read from the
    // persisted messages the same way assertions read a run.
    const trajectory = await collectTrajectory(transport, sessionID)
    const responseText = trajectory.text
    if (!responseText.trim()) throw new Error("Judge returned no text")

    return parseJudgeResponse(responseText, weights)
  } finally {
    await stopJudgeServer(server)
  }
}

/**
 * Stop the judge's server and free its port: close(), keep
 * re-signalling while the port is held, and escalate to the handle's
 * kill() at the deadline — the driver's stop() contract in miniature.
 */
async function stopJudgeServer(server: DriverServerHandle): Promise<void> {
  const { hostname, port } = new URL(server.url)
  server.close()
  const deadline = Date.now() + 10_000
  let next = 0
  // Bracket-stripped like the driver's stop(): a "[::1]" hostname is
  // URL syntax net.connect cannot resolve.
  while (await isListening(bareHost(hostname), Number(port))) {
    if (Date.now() >= deadline) {
      server.kill?.()
      return
    }
    if (Date.now() >= next) {
      server.close()
      next = Date.now() + 3_000
    }
    await sleep(200)
  }
}

/**
 * Parse the judge model's JSON response.
 *
 * Extracts JSON from the response text, handling potential markdown
 * code fencing. Validates that all expected criteria are present.
 */
function parseJudgeResponse(
  responseText: string,
  weights: Record<string, number>,
): { scores: Record<string, number>; reasoning: string } {
  // Strip markdown code fences if present
  let jsonText = responseText.trim()
  const jsonMatch = jsonText.match(/```(?:json)?\s*([\s\S]*?)```/)
  if (jsonMatch) {
    jsonText = jsonMatch[1].trim()
  }

  // Try to find JSON object in the response
  const braceStart = jsonText.indexOf("{")
  const braceEnd = jsonText.lastIndexOf("}")
  if (braceStart !== -1 && braceEnd !== -1) {
    jsonText = jsonText.slice(braceStart, braceEnd + 1)
  }

  const parsed = JSON.parse(jsonText) as {
    scores: Record<string, number>
    reasoning: string
  }

  if (!parsed.scores || typeof parsed.scores !== "object") {
    throw new Error("Judge response missing 'scores' object")
  }

  // Validate all criteria are present and scores are in range
  const scores: Record<string, number> = {}
  for (const key of Object.keys(weights)) {
    const score = parsed.scores[key]
    if (score == null || typeof score !== "number") {
      throw new Error(`Judge response missing score for criterion: ${key}`)
    }
    scores[key] = Math.max(0, Math.min(1, score))
  }

  return {
    scores,
    reasoning: parsed.reasoning ?? "",
  }
}

// ── Main judge function ──────────────────────────────────────

/**
 * Orchestrate the full judge evaluation pipeline.
 *
 * Steps: parse rubric → build prompt → call model → compute composite.
 * Retries once on malformed JSON response.
 *
 * @param opts - Judge options including rubric path, transcript, diff, and model.
 * @returns JudgeResult with composite score, per-criterion scores, pass/fail, and reasoning.
 */
export async function judge(opts: {
  rubricPath: string
  transcript: string
  workdirDiff: string
  model: string
}): Promise<JudgeResult> {
  const rubricContent = readFileSync(opts.rubricPath, "utf-8")
  const { config, criteria } = parseRubric(rubricContent)

  const prompt = buildJudgePrompt(criteria, opts.transcript, opts.workdirDiff)

  // Attempt model call with one retry on malformed JSON
  let lastError: Error | null = null
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { scores, reasoning } = await callJudgeModel(
        prompt,
        config.weights,
        opts.model,
      )

      // Compute weighted composite score
      const weightSum = Object.values(config.weights).reduce((a, b) => a + b, 0)
      let composite = 0
      for (const [key, weight] of Object.entries(config.weights)) {
        const normalizedWeight = weightSum > 0 ? weight / weightSum : 0
        composite += (scores[key] ?? 0) * normalizedWeight
      }

      return {
        composite,
        scores,
        passed: composite >= config.pass_threshold,
        reasoning,
      }
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err))
      if (attempt === 0) {
        // First failure — retry once per spec edge case
        continue
      }
    }
  }

  // Both attempts failed — throw the last error
  throw lastError ?? new Error("Judge evaluation failed")
}
