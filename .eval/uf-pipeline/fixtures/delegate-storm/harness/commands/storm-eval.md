---
description: Delegate the ledger fix to a child session through uf_delegate_command, then confirm the suite
---

You are the orchestrator. Do not edit any file yourself.

1. Call `uf_delegate_command` with:
   - `command_path`: `.opencode/commands/fix-ledger.md`
   - `agent`: `cobalt-crush-dev`
   - `prompt`: `Fix the ledger library so the whole test suite passes.`
   - `timeout`: `2400000`

2. If the call fails with a retryable `context_thrash` error (a
   `timeout.kind` of `"storm"`) or an idle timeout, re-delegate the same
   command once more with the same arguments, and add to the prompt:
   `Resume: some modules may already be fixed; rerun each module's tests
   before editing it.` Re-delegate at most twice in total. On any other
   failure, stop and report it.

3. When a delegation succeeds, run the suite yourself and print its exit
   status:

   ```bash
   python3 -m unittest discover -s tests -t .; echo "SUITE_EXIT=$?"
   ```

4. Finish with a short report: how many times you delegated, how each
   delegation ended (success, or the failure kind and message), and the
   final `SUITE_EXIT` value.

$ARGUMENTS
