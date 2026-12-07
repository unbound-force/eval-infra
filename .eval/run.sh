#!/usr/bin/env bash
# Spec 037 (US2) scenario driver (T040–T041): run the scenario profiles
# end-to-end and compare variants against the pooled baseline.
#
#   pass 1  baseline eval      — single-profile mode, scenario baseline.json
#   pass 2  score baseline     — produces the baseline score directory
#   pass 3  variant evals      — matrix mode: reviewers-t07, weakened-no-spec-check
#   pass 4  score + compare    — flags each variant against the pooled baseline
#
# Usage: .eval/run.sh [OUTPUT_DIR]
#   OUTPUT_DIR defaults to .eval/out; REPS overrides the repetition count
#   (default 3). score exits 0 whatever the scores — read the report at
#   $OUTPUT_DIR/branch/scores/report.md for flagged regressions.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DRIVER="$ROOT/driver"
OUT="${1:-$ROOT/out}"
REPS="${REPS:-3}"

run_eval() { # output-dir, profile-args...
  local outdir="$1"
  shift
  (cd "$DRIVER" && bun run-eval.ts \
    --fixtures "$ROOT/fixtures" \
    --profiles-dir "$ROOT/profiles" \
    --reps "$REPS" \
    --output "$outdir" \
    --repo unbound-force/eval-infra \
    "$@")
}

echo "── pass 1/4: baseline eval (single-profile mode) ──"
run_eval "$OUT/baseline" --profile baseline

echo "── pass 2/4: score baseline ──"
(cd "$DRIVER" && bun run score --in "$OUT/baseline" --out "$OUT/baseline/scores")

echo "── pass 3/4: variant evals (matrix mode) ──"
run_eval "$OUT/branch" --profiles reviewers-t07,weakened-no-spec-check

echo "── pass 4/4: score variants against the pooled baseline ──"
(cd "$DRIVER" && bun run score \
  --in "$OUT/branch" \
  --out "$OUT/branch/scores" \
  --baseline "$OUT/baseline/scores")

echo
echo "Done. Reports:"
echo "  baseline: $OUT/baseline/scores/report.md"
echo "  variants: $OUT/branch/scores/report.md"
