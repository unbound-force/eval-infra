---
tag: documentation
author: jay-flowers
category: context
created_at: 2026-12-07T18:51:29Z
identity: documentation-20261207T185129-jay-flowers
tier: draft
as_of: "eval-infra@af54ce2acbc54624d221c6e886d2ebd6a704fd42"
---

In the eval-infra repository, documentation-impact triage for driver changes resolves to three verified facts: (1) README.md documents only the consumer surface — fixture layout, reusable-workflow inputs, CLI flags, develop steps — and is silent on driver internals such as server cwd; (2) the repo maintains no CHANGELOG.md; (3) design rationale lives in specs/ (speckit) and openspec/changes/<name>/ (tactical, archived after completion). An internal driver fix that adds no CLI flag, workflow input, or install step therefore requires no README/AGENTS update and warrants no docs issue — its behavioral documentation belongs in the change's own openspec artifacts. Verified during the PR #49 (serve-in-workdir) review: the README "How it works" step "Starts an OpenCode server and runs the fixture's command with its prompt" stayed accurate across the server-cwd fix.
