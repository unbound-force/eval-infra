---
tag: eval-infra
author: jay-flowers
category: pattern
created_at: 2026-12-09T15:58:59Z
identity: eval-infra-20261209T155859-jay-flowers
tier: draft
as_of: "eval-infra@8fca644ac6637c926e12a69180dea734d1d11395"
---

When recording resolved agent/model settings into run artifacts for provenance (e.g. eval driver agent_settings), store a SHA-256 of large text fields such as agent prompts rather than the prompt text itself. The hash keeps run.json small, avoids persisting potentially sensitive or bulky prompt content, and still detects drift between runs — the same verifiability FR-009 asks for with none of the payload. Seen in eval-infra driver/profiles.ts agentSettings (prompt_sha256) alongside scalar settings recorded verbatim.
