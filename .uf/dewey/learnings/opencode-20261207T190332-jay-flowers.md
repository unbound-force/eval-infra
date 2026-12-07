---
tag: opencode
author: jay-flowers
category: gotcha
created_at: 2026-12-07T19:03:32Z
identity: opencode-20261207T190332-jay-flowers
tier: draft
as_of: "eval-infra@af54ce2acbc54624d221c6e886d2ebd6a704fd42"
---

When a reusable workflow generates an opencode provider config for a caller-supplied model id, the model entry's capacity limits must scale with the model, not stay fixed: opencode schedules autocompaction from limit.context, so a fixed 262144 window overstated for a smaller-context model surfaces as provider context-length errors during sessions — a runtime failure, not a config-time one. Make context/output limits workflow inputs with the constants as defaults, or constrain the model input to models matching the constant.
