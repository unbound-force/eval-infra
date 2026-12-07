## ADDED Requirements

### Requirement: Model provider

The reusable workflow MUST run its sessions and its judge on EnMaaS, configured from the caller's `opencode_config` secret. It MUST take only the EnMaaS provider's literal API key from that config and MUST write its own provider config. It MUST NOT require Google Cloud credentials or `id-token: write`.

This replaces the earlier behaviour, which had no spec here: the workflow signed in to Google Cloud with Workload Identity Federation and ran on Vertex AI.

#### Scenario: A caller passes the org's opencode config
- **GIVEN** `opencode_config` holds an opencode config whose EnMaaS provider has a literal `apiKey`
- **WHEN** the workflow runs
- **THEN** the key is masked, the sessions run on the `model` input through the workflow's own provider config, and no other part of the caller's config is used

#### Scenario: The config can't supply a key
- **GIVEN** `opencode_config` isn't JSON, has no EnMaaS provider, or its key is an `{env:...}` or `{file:...}` reference
- **WHEN** the workflow runs
- **THEN** it fails before any session starts, naming the problem without printing the config

#### Scenario: A model on another provider
- **GIVEN** the `model` input doesn't start with `enmaas/`
- **WHEN** the workflow runs
- **THEN** it fails before any session starts
