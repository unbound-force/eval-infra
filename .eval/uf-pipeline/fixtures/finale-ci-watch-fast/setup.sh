#!/usr/bin/env bash
# Control for finale-ci-watch (eval-infra#137): the same workdir with the
# fake CI passing 60 seconds after the PR is created, well inside
# finale's delegation even with uf's old 10 minutes. It passes with any
# uf, which shows the main fixture isolates the budget mismatch in
# uf#1577 from the rest of /uf.finale.
set -euo pipefail
EVAL_CI_SECONDS=60 exec bash "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/../finale-ci-watch/setup.sh"
