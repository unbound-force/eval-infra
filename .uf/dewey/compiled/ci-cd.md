---
topic: ci-cd
tier: draft
compiled_at: 2026-12-28T10:17:08Z
compiled_by: dewey-distill-auto
synthesis_model: gpt-6.2-sol
sources:
  - ci-cd-20261206T221113-jay-flowers
  - ci-cd-20261207T190325-jay-flowers
  - ci-cd-20261207T190336-jay-flowers
---

# ci-cd

## Pin GitHub Actions for maintainability

Ship three things together when pinning a GitHub Action: the 40-character commit SHA, a trailing version comment verified against the release tag, and a `dependabot.yml` that schedules updates. [ci-cd-20261206T221113-jay-flowers]

Dependabot’s `github-actions` ecosystem uses the trailing comment to resolve the current version of a pinned `uses:` ref and rewrites both the SHA and the comment when it proposes an update (CI-002/CI-003). [ci-cd-20261206T221113-jay-flowers] Without an accurate comment, version resolution degrades; without scheduled updates, pins can go stale unnoticed or have to be resolved again by hand. [ci-cd-20261206T221113-jay-flowers]

The `eval-infra` PR `quick/pin-actions` is the reference: it verified before submission that all seven pins matched their release tags and were the latest in their respective major versions, then configured weekly Dependabot updates with a one-day cooldown for third-party releases and exclusions for actions from its own organization. [ci-cd-20261206T221113-jay-flowers]

## Keep reusable workflow examples in sync with the pinned revision

A SHA-pinned `uses:` example freezes the call contract at that revision: updating the example to use renamed secrets or omit permissions that are no longer required does not change what the pinned callee expects. [ci-cd-20261207T190325-jay-flowers] If the pinned revision still requires the old secrets or permission grants, GitHub can reject the call at validation or startup. [ci-cd-20261207T190325-jay-flowers]

In `unbound-force/eval-infra` PR #50, the Vertex-to-EnMaaS provider swap updated the README example to pass `opencode_config`, but the example still pinned a revision that required the GCP secrets and `id-token: write`. [ci-cd-20261207T190325-jay-flowers]

The example cannot point to the post-merge SHA before merge, so either add a note that the pin predates the new contract and readers must re-resolve `main` before adopting it, use an `@<sha>` placeholder, or make the pin bump the immediate post-merge commit. [ci-cd-20261207T190325-jay-flowers]

When a required `workflow_call` secret changes, sweep every in-repo caller example, not just `README.md`. [ci-cd-20261207T190336-jay-flowers] Check the speckit and openspec quickstart artifacts linked from `AGENTS.md` as well: their copy-pasteable workflows can fail at startup if they omit the newly required secret. [ci-cd-20261207T190336-jay-flowers]
