---
tag: shell
author: jay-flowers
category: gotcha
created_at: 2026-12-07T19:03:34Z
identity: shell-20261207T190334-jay-flowers
tier: draft
as_of: "eval-infra@af54ce2acbc54624d221c6e886d2ebd6a704fd42"
---

jq -r prints non-string JSON values as their JSON text (objects pretty-printed across multiple lines), so shell case-pattern guards on its output only validate string shapes; a multi-line value also defeats ::add-mask:: (line-scoped) and truncates GITHUB_ENV writes at the first line. When a literal string is required from JSON, assert the type inside the jq filter (if type == "string" then . else "" end) rather than pattern-matching the stringified output.
