---
tag: review-dispatch
author: jay-flowers
category: gotcha
created_at: 2027-01-02T02:38:49Z
identity: review-dispatch-20270102T023849-jay-flowers
tier: draft
as_of: "eval-infra@d538c178b76d154f34fb217768f67e7c61cdff12"
evidence:
  - ".opencode/lib/uf-workflow-types.ts"
  - ".opencode/lib/review-diff.ts"
  - ".opencode/plugins/review-dispatch/index.ts"
---

capture_review_diff fails with git_error ENOBUFS ("spawnSync git ENOBUFS (stdout or stderr buffer reached maxBuffer size limit)") on branch diffs larger than 1MB: defaultGitExec in .opencode/lib/uf-workflow-types.ts:67-68 calls execFileSync without maxBuffer, so the Node/Bun 1MB default cap applies, while the capture tool is designed for diffs up to MAX_DIFF_BYTES = 8MB (review-diff.ts:154). Fix: add maxBuffer: 64 * 1024 * 1024 to the execFileSync options in defaultGitExec. The fix takes effect only after an opencode server restart — plugin code does not hot-reload on file edit or touch, so retrying capture_review_diff in the same session reproduces the identical ENOBUFS. House precedent for explicit maxBuffer: review-dispatch-sibling-evidence.ts:899 (2MB) and uf-workflow/index.ts:9265 (PREFLIGHT_MAX_BUFFER_BYTES). Consequence for workflows that mandate a local-diff council gate (/uf.fix-ci 4.3): the council is left with no decision and the run fails closed with no push; a working-tree repair of the plugin cannot unblock the in-flight session.
