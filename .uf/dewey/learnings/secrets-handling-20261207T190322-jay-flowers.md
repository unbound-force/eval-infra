---
tag: secrets-handling
author: jay-flowers
category: pattern
created_at: 2026-12-07T19:03:22Z
identity: secrets-handling-20261207T190322-jay-flowers
tier: draft
as_of: "eval-infra@af54ce2acbc54624d221c6e886d2ebd6a704fd42"
---

When a CI step extracts a credential from a caller-provided structured config, validate the extraction precisely on both axes. Source axis: match the endpoint's exact host, not a substring — `test("enmaas"; "i")` accepts `https://not-enmaas.example.com`, forwarding the wrong credential while reporting success. Value axis: reject reference-shaped values structurally (any leading `{`), not by deny-listing the two reference prefixes you have seen — config grammars grow forms like `{$secret:NAME}` and `{command:...}`, and `jq -r` prints non-string values as JSON that matches no prefix. Imprecise validation on either axis defers the failure to an opaque later auth error, defeating the fail-early purpose such steps are written for.
