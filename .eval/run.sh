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
#   (default 3). score exits 0 whatever the scores, so the driver itself
#   asserts the pipeline produced a scored, comparable report — a vacuous
#   run (no scored variants, nothing to compare) exits non-zero instead of
#   silently rendering an empty comparison.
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

# Fail loudly when a score directory holds no scored variants: `score` exits
# 0 by design, so without this assertion a broken scenario pipeline (every
# run skipped for a missing answer key) renders an empty report and passes.
assert_scored() { # scores-dir, label
  local scores_dir="$1" label="$2"
  (cd "$DRIVER" && SCORES="$scores_dir/scores.json" LABEL="$label" bun -e '
    const fs = require("node:fs");
    const report = JSON.parse(fs.readFileSync(process.env.SCORES, "utf8"));
    if (!Array.isArray(report.variants) || report.variants.length === 0) {
      console.error(process.env.LABEL + ": no scored variants — the eval pipeline produced nothing to compare");
      process.exit(1);
    }
    console.log(process.env.LABEL + ": " + report.variants.length + " scored variant(s)");
  ')
}

echo "── pass 1/4: baseline eval (single-profile mode) ──"
run_eval "$OUT/baseline" --profile baseline

echo "── pass 2/4: score baseline ──"
(cd "$DRIVER" && bun run score \
  --in "$OUT/baseline" \
  --out "$OUT/baseline/scores" \
  --fixtures "$ROOT/fixtures")
assert_scored "$OUT/baseline/scores" "baseline"

echo "── pass 3/4: variant evals (matrix mode) ──"
run_eval "$OUT/branch" --profiles reviewers-t07,weakened-no-spec-check

echo "── pass 4/4: score variants against the pooled baseline ──"
(cd "$DRIVER" && bun run score \
  --in "$OUT/branch" \
  --out "$OUT/branch/scores" \
  --fixtures "$ROOT/fixtures" \
  --baseline "$OUT/baseline/scores")
assert_scored "$OUT/branch/scores" "variants"
if grep -q "Nothing to compare" "$OUT/branch/scores/report.md"; then
  echo "variants: comparison is empty — no scenario and variant shared with the baseline" >&2
  exit 1
fi

echo
echo "Done. Reports:"
echo "  baseline: $OUT/baseline/scores/report.md"
echo "  variants: $OUT/branch/scores/report.md"
