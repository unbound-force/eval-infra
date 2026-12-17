#!/usr/bin/env bash
# Run the uf-pipeline evals (eval-infra#135, #136, #137) locally, the way the
# reusable workflow runs them in CI: OpenCode gets a throwaway config
# home holding only the EnMaaS provider, so your own plugins, agents and
# context-pruning settings do not change the runtime under test.
#
# Usage: .eval/uf-pipeline/run.sh OUTPUT_DIR [driver options...]
#   ENMAAS_KEY   EnMaaS API key (required)
#   MODEL        model id (default enmaas/rits/zai-org/glm-5-3)
#   UF_SOURCE_DIR  repository whose .opencode/ supplies uf (default: this one)
#
# Example: the storm fixture and its control, one rep each:
#   ENMAAS_KEY=... .eval/uf-pipeline/run.sh /tmp/storm --only '^delegate-storm' --profile small-context
#
# The driver writes runs.db, trajectories/ and per-rep run.json under
# OUTPUT_DIR; metrics.ts then prints the per-run pipeline measures.
# OpenCode's own database (every message and part, with timings) is kept
# in OUTPUT_DIR/opencode-data/ for replay-storm-probe.ts.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$ROOT/../.." && pwd)"
OUT="${1:?usage: run.sh OUTPUT_DIR [driver options...]}"
shift
: "${ENMAAS_KEY:?set ENMAAS_KEY to an EnMaaS API key}"
MODEL="${MODEL:-enmaas/rits/zai-org/glm-5-3}"

home="$(mktemp -d "${TMPDIR:-/tmp}/uf-pipeline-eval.XXXXXX")"
trap 'rm -rf "$home"' EXIT
mkdir -p "$home/config/opencode"
jq -n --arg model "$MODEL" '{
  "$schema": "https://opencode.ai/config.json",
  model: $model,
  small_model: $model,
  provider: {enmaas: {
    npm: "@ai-sdk/openai-compatible",
    name: "EnMaaS",
    options: {baseURL: "https://api.enmaas.devshift.net/v1", apiKey: "{env:ENMAAS_KEY}"},
    models: {($model | ltrimstr("enmaas/")): {
      name: ($model | ltrimstr("enmaas/")),
      limit: {context: 262144, output: 65536}
    }}
  }}
}' > "$home/config/opencode/opencode.json"

mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd)"
export ENMAAS_KEY
(
  cd "$REPO/driver"
  XDG_CONFIG_HOME="$home/config" \
  XDG_DATA_HOME="$home/data" \
  XDG_STATE_HOME="$home/state" \
  XDG_CACHE_HOME="$home/cache" \
  env -u OPENCODE_CONFIG_DIR -u OPENCODE_CONFIG_CONTENT \
  bun run-eval.ts \
    --fixtures "$ROOT/fixtures" \
    --model "$MODEL" \
    --output "$OUT" \
    --repo unbound-force/eval-infra \
    "$@"
) || status=$?
if ls "$home/data/opencode/opencode.db"* >/dev/null 2>&1; then
  mkdir -p "$OUT/opencode-data"
  cp "$home/data/opencode/opencode.db"* "$OUT/opencode-data/"
fi
(cd "$REPO/driver" && bun "$ROOT/metrics.ts" "$OUT")
exit "${status:-0}"
