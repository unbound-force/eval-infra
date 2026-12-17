#!/usr/bin/env bash
# Control for awa-resume (eval-infra#136): the same resume state with a
# plain APPROVE latest spec review, which uf resumes past today. It shows
# the fixture isolates the APPROVE WITH ADVISORIES path.
set -euo pipefail
EVAL_LATEST_VERDICT=APPROVE exec bash "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/../awa-resume/setup.sh"
