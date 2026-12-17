#!/usr/bin/env bash
# Control for delegate-storm (eval-infra#135): the same workdir with
# delegation.storm_threshold at 10, uf's maximum, so the storm detector
# cannot fire within the task. The difference between the two fixtures'
# storm aborts, re-delegations and tokens is the cost of uf#1576.
set -euo pipefail
EVAL_STORM_THRESHOLD=10 exec bash "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/../delegate-storm/setup.sh"
