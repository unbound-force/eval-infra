# Design: Run the reusable workflow's models on EnMaaS

## Context

unbound-force/unbound-force's nightly evals already run this driver on EnMaaS. They take the key from `OPENCODE_CONFIG_CONTENT` with `.eval/lib/key-from-opencode-config.sh`, write a pinned provider config, and run `enmaas/rits/zai-org/glm-5-3`. The reusable workflow and the self test are the only Vertex users in eval-infra.

## Goals / Non-Goals

### Goals
- One provider and one secret for every Unbound Force eval.
- The caller's config can't change the runtime beyond its key.

### Non-Goals
- Supporting providers other than EnMaaS. A provider input can come when a caller needs one.
- Making profiles reach the server. `applyProfile` sets `OPENCODE_CONFIG_CONTENT`, which the SDK replaces with `"{}"`, so profiles have no effect today. That's a separate fix; this change only moves their model names.
- Moving the opencode pin (1.18.11). uf and bump-bot run this driver on 1.19.0, but that's its own change.

## Decisions

- **The key, not the config.** As in uf: the caller's config may carry permissions, plugins or a model that would change what's measured.
- **A config file, not the environment.** The SDK starts `opencode serve` with `OPENCODE_CONFIG_CONTENT="{}"`, so the provider goes in `~/.config/opencode/opencode.json`, which opencode merges as the global config.
- **The key in `GITHUB_ENV`, masked.** The run step needs it in its environment, where the config's `{env:ENMAAS_KEY}` reads it.
- **The model's entry generated from the input.** EnMaaS models must be declared in the provider config. The entry uses EnMaaS's 262144-token context cap, from the gateway's 10 MiB request limit.

## Risks / Trade-offs

- A fork PR still gets no secrets, so the self test still runs only on same-repo PRs, pushes to main, the schedule and by hand. Unchanged.
- The judge now runs on GLM instead of Claude, so scores may differ from past Vertex runs.
