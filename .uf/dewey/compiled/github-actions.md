---
topic: github-actions
tier: draft
compiled_at: 2026-12-28T10:19:05Z
compiled_by: dewey-distill-auto
synthesis_model: gpt-6.2-sol
sources:
  - github-actions-20261206T221104-jay-flowers
  - github-actions-20261206T221116-jay-flowers
  - github-actions-20261208T192707-jay-flowers
  - github-actions-20261208T192708-jay-flowers
---

# github-actions

## Verify action pins against the API

When the GitHub API returns a ref object of type `tag`, the release tag is annotated, and the SHA in that response identifies the tag object rather than the commit [github-actions-20261206T221104-jay-flowers]. Dereference the tag object to its target commit before writing the 40-character SHA in `uses:` [github-actions-20261206T221104-jay-flowers]. The eval-infra pin-actions PR pre-flight dereferenced the annotated tags and verified that all 7 pins matched their claimed version comments, satisfying CI-002 [github-actions-20261206T221104-jay-flowers].

## Keep reusable-workflow self-tests local

A repository self-test must run the reusable workflow version under review, so keep its `uses:` reference local and ref-less rather than pinning it to a commit SHA [github-actions-20261206T221116-jay-flowers]. In eval-infra, `ci_self_test.yml` calls `./.github/workflows/reusable_opencode_eval.yml` without an `@ref`, so the call resolves to the PR’s merge commit [github-actions-20261206T221116-jay-flowers]. Under CI-001, treat that local call as a justified exemption while still requiring every third-party action inside the called workflow to be SHA-pinned [github-actions-20261206T221116-jay-flowers]. Header-comment examples that show `@main` for external callers are documentation, not live references to fix in a pinning PR; the README instructs callers to pin to a full SHA and re-resolve it deliberately [github-actions-20261206T221116-jay-flowers].

## Normalize JSONC secrets before filtering

OpenCode configs can contain comments and trailing commas, but `jq` has no JSONC mode, so normalize the config secret to plain JSON before filtering it [github-actions-20261208T192707-jay-flowers]. In eval-infra, every eval run failed at the `jq` count check until normalization was added [github-actions-20261208T192707-jay-flowers]. Run `setup-bun` before the first step that needs Bun, normalize with `printf '%s' "$CONFIG" | bun -e 'process.stdout.write(JSON.stringify(Bun.JSONC.parse(await Bun.stdin.text())))'`, and assign the result back to `CONFIG` so every downstream `jq` call reads the converted value [github-actions-20261208T192707-jay-flowers].

## Keep parser errors from exposing secrets

Bun and `jq` can quote offending input in parse errors, and GitHub’s masking may miss partial or transformed values [github-actions-20261208T192708-jay-flowers]. When parsing a secret-bearing config, redirect parser stderr with `2>/dev/null` and stop before dependent work starts if parsing fails [github-actions-20261208T192708-jay-flowers]. Emit a generic `::error::` annotation that names the secret and expected format, says that parser details were suppressed, and explains how to validate locally so operators can distinguish malformed input from a tool failure [github-actions-20261208T192708-jay-flowers].
