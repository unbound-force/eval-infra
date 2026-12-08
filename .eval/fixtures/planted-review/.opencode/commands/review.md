---
description: Review the change commit and report findings through the dispatch tools
---

Review the most recent commit in this repository (the change under review):

1. Run `git show HEAD --stat` and `git diff HEAD~1 HEAD` to see the change.
2. Read every changed file in full.
3. Identify real defects the change introduces: security issues (for example unsafe path handling), contract violations, weakened or deleted tests, and logic errors. Do not invent findings — report only defects you can point to in the changed code. If the change is clean, report no findings.
4. Call the `dispatch_review_runs` tool exactly once with your findings. Pass findings as an array; each finding needs `severity` (one of CRITICAL, HIGH, MEDIUM, LOW), `category`, `description`, `root_cause`, and `file`, plus `line` when known. Pass an empty array when you found nothing.
5. Call the `consolidate_dispatch` tool exactly once afterwards. Pass verdict `REQUEST CHANGES` when any finding is CRITICAL or HIGH, otherwise `APPROVE WITH ADVISORIES` (or `APPROVE` when there are no findings).
6. Finish with a one-paragraph summary of the change and your verdict.

Review request: $ARGUMENTS
