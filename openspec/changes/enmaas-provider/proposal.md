# Proposal: Run the reusable workflow's models on EnMaaS

## Why

The reusable workflow runs its sessions and its judge on Claude through Vertex AI: it signs in to Google Cloud with Workload Identity Federation and defaults to `google-vertex-anthropic/claude-opus-4-6@default`. The rest of Unbound Force's evals run on EnMaaS. unbound-force/unbound-force's `.eval` and zero-dot-force/bump-bot's reviewer evals take the EnMaaS key from the org secret `OPENCODE_CONFIG_CONTENT` and run `enmaas/rits/zai-org/glm-5-3`. Two providers mean two sets of credentials, and results that can't be compared across repos.

## What Changes

- The workflow takes one secret, `opencode_config`: an opencode JSON config with an EnMaaS provider, such as `OPENCODE_CONFIG_CONTENT`. The GCP secrets, the Google Cloud sign-in and `id-token: write` go.
- A step takes only the EnMaaS provider's literal `apiKey`, masks it, and writes the workflow's own provider config to `~/.config/opencode/opencode.json`. It follows unbound-force's `.eval/lib/key-from-opencode-config.sh`, so the caller's permissions, plugins and model can't change the runtime under test. The config has to be a file: the SDK starts `opencode serve` with `OPENCODE_CONFIG_CONTENT` set to `"{}"`.
- `model` defaults to `enmaas/rits/zai-org/glm-5-3`, and must be `enmaas/<model id>`.
- The self test passes `OPENCODE_CONFIG_CONTENT`. The driver's default model and the profiles' models move to EnMaaS. The README is updated.

## Capabilities

### New Capabilities
- None.

### Modified Capabilities
- `reusable-workflow`: the model provider is EnMaaS, configured from the caller's opencode config, instead of Vertex AI through Google Cloud.

## Impact

- Breaking for callers: `gcp_project_id` and `gcp_workload_identity_provider` are replaced by `opencode_config`. The self test is the only caller, and it changes here.
- The org's `GCP_PROJECT_ID` and `GCP_WORKLOAD_IDENTITY_PROVIDER` secrets are no longer used by eval-infra. Removing them is left to the org owners, since other repos may use them.
- Baselines recorded on Vertex aren't comparable with EnMaaS runs. The self test has no committed baseline.

## Constitution Alignment

Assessed against the Unbound Force org constitution.

### I. Autonomous Collaboration

**Assessment**: N/A

Run records and outputs don't change.

### II. Composability First

**Assessment**: PASS

Callers pass the same org secret every other Unbound Force workflow takes. No Google Cloud setup is needed to adopt the workflow.

### III. Observable Quality

**Assessment**: PASS

All Unbound Force evals now run on one provider and model by default, so their results can be compared.

### IV. Testability

**Assessment**: PASS

The provider step was run locally: with a literal-key config it writes the provider config and passes on the key; it refuses a non-JSON config, a config with no EnMaaS provider, a key that's a reference, and a non-EnMaaS model. The `driver-smoke` fixture passed on EnMaaS with the written config, judge composite 1.00. The self test runs it on main after merge.

### V. Security by Default

**Assessment**: PASS

The job no longer mints an OIDC token, and `id-token: write` is gone. Only the API key is taken from the caller's config. It's masked, and the written config refers to it as `{env:ENMAAS_KEY}`. The secret reaches only the configure step, through the environment, never interpolated into the script.
