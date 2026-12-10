---
tag: content-pipeline
author: jay-flowers
category: pattern
created_at: 2026-12-10T15:20:13Z
identity: content-pipeline-20261210T152013-jay-flowers
tier: draft
as_of: "eval-infra@01fe83c1be649c5a6848abcaa03c41d3787f20bd"
---

In review dispatches the Curator persona is prohibited from creating GitHub issues, so the file-an-issue checklist steps must degrade to reporting ready-to-file issue text plus the full `gh issue create` command inside the finding's recommendation. Before concluding any issue is missing, run an unfiltered `gh issue list --repo <repo> --state open` rather than only label-filtered searches: repos track content work by title prefix (`content:`, `docs:`, `README:`, `AGENTS.md:`) without ever creating `docs`/`blog`/`tutorial` labels, in which case label-filtered searches silently return empty and a label-based duplicate check produces false "missing issue" findings at MEDIUM severity. The correct final state for a dispatched Curator: gaps already tracked by an open issue are referenced by number (no duplicate filed, no missing-issue finding), and only genuinely untracked gaps become findings carrying ready-to-file text — the label absence itself, when it defeats duplicate checks, is the actual finding, at LOW.
