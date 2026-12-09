---
tag: ci-security
author: jay-flowers
category: gotcha
created_at: 2026-12-09T15:59:01Z
identity: ci-security-20261209T155901-jay-flowers
tier: draft
as_of: "eval-infra@8fca644ac6637c926e12a69180dea734d1d11395"
---

Env-var indirection (`env: VAR: ${{ inputs.x }}` then `"$VAR"` in run:) blocks GitHub Actions expression injection but does NOT block bash command substitution: inside double quotes, `$(...)` and backticks still execute. A reusable-workflow string input that ever carries expression-derived or user-controlled content (PR titles, workflow_dispatch inputs) is therefore a command-execution vector at the `"$GITHUB_WORKSPACE/$VAR"` expansion site, and `../` values also escape the workspace since downstream existence checks validate existence, not containment. Validate such inputs with a character-class check (e.g. `[[ \"$VAR\" =~ ^[A-Za-z0-9._/-]+$ ]]`) before use in any run script. Seen in eval-infra reusable_opencode_eval.yml's new profiles-dir input.
