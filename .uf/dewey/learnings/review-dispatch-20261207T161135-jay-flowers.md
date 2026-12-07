---
tag: review-dispatch
author: jay-flowers
category: pattern
created_at: 2026-12-07T16:11:35Z
identity: review-dispatch-20261207T161135-jay-flowers
tier: draft
as_of: "eval-infra@b6b6cbf67af6f75dc1abf2921ea3bf0ae6c40596"
---

When a PR body claims a cross-repo spec's task range (e.g. "tasks T033–T042"), verify each claimed task's concrete artifact exists at the head SHA before treating the claim as delivery evidence: diff the changed-files list against the tasks' named files, and glob for the artifacts in the checkout. Absent artifacts mean the claim (and any [x] checkboxes in the spec repo's tasks.md) overstates completion — file it as a delivery-integrity finding rather than trusting the PR description.
