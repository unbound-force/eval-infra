# Tasks: Run the reusable workflow's models on EnMaaS

## 1. Workflows

- [x] 1.1 `reusable_opencode_eval.yml`: `opencode_config` replaces the GCP secrets; drop the Google Cloud steps, the Vertex environment and `id-token: write`; add the EnMaaS provider step; default `model` to `enmaas/rits/zai-org/glm-5-3`.
- [x] 1.2 `ci_self_test.yml`: pass `OPENCODE_CONFIG_CONTENT`; drop `id-token: write`.

## 2. Defaults and docs

- [x] 2.1 [P] The driver's default model and the profiles' models.
- [x] 2.2 [P] README: the usage example, the inputs table, the provider and local-run sections.

## 3. Verify

- [x] 3.1 `actionlint` on both workflows.
- [x] 3.2 Run the provider step locally: a literal-key config passes; a non-JSON config, no EnMaaS provider, a reference key and a non-EnMaaS model are refused.
- [x] 3.3 Run `driver-smoke` with the written config on EnMaaS.
- [ ] 3.4 The self test passes on main after merge.
