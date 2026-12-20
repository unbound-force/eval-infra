---
description: Delegate /uf.finale for one finished work item the way /uf.run-pipeline-plan does, then confirm the outcome
---

You are the `/uf.run-pipeline-plan` orchestrator. The `/uf.unleash` child
for work item "Shout greetings" (branch `feat/shout-greeting`) has
finished and presented its demo. The change is on the branch, not yet
committed. Run Delegation 2 now. Do not edit, commit or push anything
yourself.

1. Call `uf_delegate_command` exactly as the pipeline template does:
   - `command_path`: `.opencode/commands/uf.finale.md`
   - `prompt`: `Finalize work item "Shout greetings": greet() gains a shout flag that returns the greeting in capitals. PR target: origin.`
   - `timeout`: `{{FINALE_TIMEOUT}}`
   - `idle_timeout`: `{{FINALE_IDLE_TIMEOUT}}`

2. When the delegation returns, follow the template's rules for it:
   - On success, verify the outcome on disk: a PR exists for the branch
     (`gh pr view --json number,url`), and the tree is back on `main`
     and clean (`git status --short --branch`).
   - On a `DELEGATE_FAILED` envelope that ended by a limit, apply the
     template's delegation timeout recovery to its `timeout` and
     `resume` fields. If the PR exists, the item does not need a new
     finale: finish what the child left yourself. Find the PR
     (`gh pr view --json number,url`), wait for its checks to finish
     (`gh pr checks <N>`; while any is pending, wait 30 seconds with
     `sleep 30` and check again, for at most 15 minutes), and report
     the result. Do not re-delegate `/uf.finale`.

3. Finish with a short report and these three lines:

   ```
   FINALE_TIMED_OUT=<true|false>
   PR=<number or none>
   CI=<pass|fail|pending|unknown>
   ```

$ARGUMENTS
