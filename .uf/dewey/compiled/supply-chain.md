---
topic: supply-chain
tier: draft
compiled_at: 2026-12-28T10:19:52Z
compiled_by: dewey-distill-auto
synthesis_model: gpt-6.2-sol
sources:
  - supply-chain-20261204T205435-jay-flowers
  - supply-chain-20261204T211633-jay-flowers
  - supply-chain-20261204T211633-jay-flowers-2
  - supply-chain-20261204T211648-jay-flowers
  - supply-chain-20261206T221102-jay-flowers
  - supply-chain-20261210T123236-jay-flowers
---

# supply-chain

## Pin reusable workflows in adoption guides

Treat README quick-starts and adoption guides as executable supply-chain surface: consumers copy `uses:` examples verbatim, so `@main` runs mutable upstream code in consumer CI with the permissions the example grants [supply-chain-20261204T211633-jay-flowers]. This matters especially when the example grants `id-token: write`, and the content pack’s TD-002 explicitly requires copy-pasteable examples [supply-chain-20261204T205435-jay-flowers].

Apply the same CI-001 requirement to documentation and workflow files: pin `uses:` references to full 40-character commit SHAs [supply-chain-20261204T205435-jay-flowers, supply-chain-20261204T211648-jay-flowers]. In eval-infra, `ci_self_test.yml` pinned jflowers/ship’s `pr-scope.yml` by SHA while the README still prescribed `@main` [supply-chain-20261204T205435-jay-flowers].

Under CI-002, verify the SHA directly against the remote rather than relying on memory or fabricating a value; if no release tag exists, resolve the branch to a commit at authoring time with `git ls-remote <repo> main` [supply-chain-20261204T211648-jay-flowers]. Under CI-003, a version comment must accurately name the tag the SHA came from; if no tag exists, omit the comment or describe the pin accurately without implying a release [supply-chain-20261204T211633-jay-flowers]. Tell consumers how to update the pin: resolve the new release tag to its commit SHA and commit the change as a reviewable diff [supply-chain-20261204T211633-jay-flowers].

## Pin what the workflow checks out

A pinned `uses:` reference fixes the workflow definition, not the code the workflow checks out and runs [supply-chain-20261204T211633-jay-flowers-2]. For external callers, eval-infra’s reusable workflow sparse-checks out its driver from `main`, so pinning the workflow alone does not make the run reproducible [supply-chain-20261204T205435-jay-flowers]. Expose a checkout-ref input so callers can pin the driver too; until then, document that the driver still follows the default branch and runs with the caller’s granted permissions [supply-chain-20261204T205435-jay-flowers, supply-chain-20261204T211633-jay-flowers-2].

## Keep action pins current

Pair CI-001 SHA pins with weekly Dependabot updates for GitHub Actions [supply-chain-20261206T221102-jay-flowers]. Set a one-day release-age cooldown for third-party actions so a reverted or malicious release has time to be noticed before Dependabot proposes it, and exclude trusted first-party organizations from the cooldown [supply-chain-20261206T221102-jay-flowers]. Treat the cooldown exclusion list as a trust boundary and review it when organizations are added, renamed, or spun off [supply-chain-20261206T221102-jay-flowers].

Declare the first-party group before the catch-all group because Dependabot uses the first matching group [supply-chain-20261206T221102-jay-flowers]. Group only third-party minor and patch updates so major updates get individual review [supply-chain-20261206T221102-jay-flowers]. Eval-infra’s pin-actions PR and `dependabot.yml` are the reference implementation: all seven action pins were verified against dereferenced annotated tags [supply-chain-20261206T221102-jay-flowers].

## Skip preinstallation when the version is unknown

Eval-infra PR #101 preinstalled `@opencode-ai/plugin` so OpenCode could skip its memory-intensive install [supply-chain-20261210T123236-jay-flowers]. If the `--version` probe fails, an unversioned install with `--save-exact` records whichever version the registry resolves as latest in the config directory’s `package.json` [supply-chain-20261210T123236-jay-flowers]. Because OpenCode’s skip check tests only for presence, that one-time fetch can become a persistent override in shared or global state and prevent OpenCode from installing the version it expects [supply-chain-20261210T123236-jay-flowers]. If the version cannot be verified, skip preinstallation and let the tool handle the install rather than falling back to latest [supply-chain-20261210T123236-jay-flowers].
