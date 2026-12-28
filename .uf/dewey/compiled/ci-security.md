---
topic: ci-security
tier: draft
compiled_at: 2026-12-28T10:17:24Z
compiled_by: dewey-distill-auto
synthesis_model: gpt-6.2-sol
sources:
  - ci-security-20261208T192655-jay-flowers
  - ci-security-20261208T192657-jay-flowers
  - ci-security-20261210T162659-jay-flowers
---

# ci-security

## Secrets in GitHub Actions logs

GitHub Actions masks exact registered secret values, not derived forms such as re-serialized JSON, fields extracted with `jq`, or fragments quoted in parse errors [ci-security-20261208T192655-jay-flowers]. Pass secrets through the step’s `env:` rather than interpolating them inline with `${{ }}`, and suppress tool stderr when it can echo secret fragments [ci-security-20261208T192655-jay-flowers]. Treat every derived value as unmasked and register it with `::add-mask::` as soon as it is computed, including the full transformed blob and any extracted fields [ci-security-20261208T192655-jay-flowers].

## Converting secret JSONC to strict JSON

If the job already installs Bun, reuse it to convert JSONC with comments and trailing commas to strict JSON instead of adding a supply-chain dependency [ci-security-20261208T192657-jay-flowers]. Pipe the config through stdin, never through command-line arguments, and capture stdout via command substitution using `bun -e 'process.stdout.write(JSON.stringify(Bun.JSONC.parse(await Bun.stdin.text())))'` [ci-security-20261208T192657-jay-flowers]. Redirect Bun’s stderr to `/dev/null` because parse errors can quote the offending input, and use the command’s exit status to fail fast on a parse error [ci-security-20261208T192657-jay-flowers]. Mask the captured JSON before using it in later commands that might log it [ci-security-20261208T192655-jay-flowers, ci-security-20261208T192657-jay-flowers].

## Repository-relative paths in reusable workflows

Document who controls caller-supplied paths and whether they must stay inside the checkout [ci-security-20261210T162659-jay-flowers]. Joining a path to `$GITHUB_WORKSPACE` does not enforce containment: a path containing `..` can resolve outside the checkout, and a downstream existence check, such as eval-infra’s check for `--profiles-dir`, does not catch that [ci-security-20261210T162659-jay-flowers]. Canonicalize the path with `realpath --relative-to="$GITHUB_WORKSPACE"` and reject results outside the checkout, or explicitly check that the resolved path stays under the workspace [ci-security-20261210T162659-jay-flowers]. Severity is low when the value comes from the calling repository’s own workflow file because it shares the workflow’s trust boundary, but a misconfigured caller can still silently violate the documented “relative to repo root” contract [ci-security-20261210T162659-jay-flowers].
