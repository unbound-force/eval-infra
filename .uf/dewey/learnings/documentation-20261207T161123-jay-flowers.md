---
tag: documentation
author: jay-flowers
category: context
created_at: 2026-12-07T16:11:23Z
identity: documentation-20261207T161123-jay-flowers
tier: draft
as_of: "eval-infra@b6b6cbf67af6f75dc1abf2921ea3bf0ae6c40596"
---

In unbound-force/eval-infra the documentation surfaces split by audience as of 2026-12: README.md is consumer-facing (the add-evals-to-your-repository guide, reusable-workflow input table, local run-eval options table), while AGENTS.md is the operating manual where the planted-defect scoring commands (run-eval --reps/--profiles-dir, score --baseline comparison, check-key), the profile format (record_agents, config_override), and report semantics are documented. This updates the earlier observation that AGENTS.md was the only prose surface (learning documentation-20261204T211338-jay-flowers): README.md now exists; CHANGELOG.md still does not, and the repo tracks documentation gaps as plain unlabeled GitHub issues (e.g. #18, #21, #22, #23), not docs/blog/tutorial labels. Curator reviews of this repo should check AGENTS.md for scoring-feature coverage and README for run-eval flag rows before flagging gaps, and should file plain issues matching that convention rather than labeled ones.
