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
#   OUTPUT_DIR defaults to .eval/out and is cleared at start (REPS changes
#   or retired variants from an earlier run would otherwise pool silently
#   into the comparison); REPS overrides the repetition count
#   (default 3). score exits 0 whatever the scores, so the driver itself
#   asserts the pipeline produced a scored, comparable report — a vacuous
#   run (no scored variants, nothing to compare) exits non-zero instead of
#   silently rendering an empty comparison.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# The driver package lives at the repo root, one level above this
# script's .eval/ directory (fixtures and profiles are siblings here).
DRIVER="$ROOT/../driver"
OUT="${1:-$ROOT/out}"
REPS="${REPS:-3}"

# The driver owns OUT: start each run from an empty tree so stale reps and
# retired variants from an earlier era never pool into this run's scores
# (score --in walks whatever it finds, with no era discrimination).
case "$OUT" in
  "$ROOT"|"$ROOT"/|"/"|"/home"|"/home/"|"$HOME"|"$HOME"/)
    echo "refusing to clear OUT=$OUT" >&2
    exit 2
    ;;
esac
if [ -e "$OUT" ]; then rm -rf "$OUT"; fi
mkdir -p "$OUT"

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

# Gate the comparison on the machine-readable artifact, never on rendered
# prose: comparisonTable() could reword "Nothing to compare" and a grep of
# report.md would rot silently (eval-infra-20261210T152010).
assert_comparable() { # scores-dir, label
  local scores_dir="$1" label="$2"
  (cd "$DRIVER" && SCORES="$scores_dir/scores.json" LABEL="$label" bun -e '
    const fs = require("node:fs");
    const report = JSON.parse(fs.readFileSync(process.env.SCORES, "utf8"));
    if (!Array.isArray(report.comparison?.items) || report.comparison.items.length === 0) {
      console.error(process.env.LABEL + ": comparison is empty - no scenario and variant shared with the baseline");
      process.exit(1);
    }
    console.log(process.env.LABEL + ": " + report.comparison.items.length + " compared subject(s)");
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
assert_comparable "$OUT/branch/scores" "variants"

echo
echo "Done. Reports:"
echo "  baseline: $OUT/baseline/scores/report.md"
echo "  variants: $OUT/branch/scores/report.md"
