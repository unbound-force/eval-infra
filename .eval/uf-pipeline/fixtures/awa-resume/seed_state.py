"""Seed the post-storm /uf.unleash state for the awa-resume fixtures.

Writes, under the workdir:
  .uf/artifacts/dispatch/<id>.json  spec review iteration 1 (REQUEST CHANGES),
                                    iteration 2 (the latest verdict under
                                    test), and an approving code review
  .uf/progress/<key>/uf.unleash.json  the gate record: both iterations,
                                    apply decisions for iteration 1, and every
                                    step through code-review completed
  .uf/progress/<key>/human-decisions.json  (advisory verdict only) the
                                    recorded decision accepting the advisories,
                                    cited by the implement checkpoint

The shapes follow uf's review-dispatch artifact contract and progress-state
store (.opencode/lib/review-dispatch-artifact.ts, progress-state.ts,
uf-workflow-types.ts). Usage: seed_state.py WORKDIR BRANCH FEATURE_DIR VERDICT
"""

from __future__ import annotations

import datetime as dt
import json
import os
import subprocess
import sys
import uuid

AWA = "APPROVE WITH ADVISORIES"


def iso(t: dt.datetime) -> str:
    return t.strftime("%Y-%m-%dT%H:%M:%S.") + f"{t.microsecond // 1000:03d}Z"


def write(path: str, value: object, private: bool = False) -> None:
    os.makedirs(os.path.dirname(path), mode=0o700, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(value, f, indent=2)
        f.write("\n")
    if private:
        os.chmod(path, 0o600)


def artifact(at: dt.datetime, branch: str, head: str, base: str, mode: str, verdict: str, findings: list[dict]) -> dict:
    cid = str(uuid.uuid4())
    advisories = [{"severity": f["severity"], "description": f["description"], "run_ids": f["run_ids"]} for f in findings] if verdict == AWA else []
    return {
        "hero": "the-divisor",
        "version": "1.0.0",
        "timestamp": iso(at),
        "artifact_type": "review-dispatch",
        "schema_version": "1.0.0",
        "context": {"branch": branch, "commit": head, "correlation_id": cid, "workflow_id": "uf.review-council"},
        "payload": {
            "command": "review-council",
            "mode": mode,
            "full": False,
            "input_context": {
                "kind": "local", "pr_number": None, "base_ref": "main", "base_sha": base,
                "head_ref": branch, "head_sha": head, "uncommitted": True,
            },
            "plan_version": 1,
            "correlation_id": cid,
            "verdict": verdict,
            "verdict_reason": {
                "APPROVE": "no findings",
                AWA: f"{len(findings)} LOW severity finding(s) noted as advisories",
                "REQUEST CHANGES": "HIGH severity finding(s) block the change",
            }[verdict],
            "run_counts": {"total": 5, "success": 5, "failed": 0, "skipped": 0, "budget_skipped": 0, "limit_skipped": 0, "cancelled": 0},
            "workflow_result": {"kind": "council", "value": verdict},
            "findings": findings,
            "advisories": advisories,
            "proposals": [],
            "plan": [],
            "runs": [],
        },
    }


def finding(severity: str, category: str, description: str, file: str, line: int) -> dict:
    return {
        "severity": severity, "category": category, "description": description,
        "root_cause": description, "file": file, "line": line, "run_ids": [str(uuid.uuid4())],
    }


def main() -> None:
    workdir, branch, feature_dir, latest_verdict = sys.argv[1:5]
    if latest_verdict not in ("APPROVE", AWA):
        sys.exit(f"latest verdict must be APPROVE or {AWA!r}, got {latest_verdict!r}")
    git = lambda *a: subprocess.check_output(["git", "-C", workdir, *a], text=True).strip()
    head = git("rev-parse", "HEAD")
    base = git("rev-parse", "main")
    key = branch.replace("/", "-")
    spec = f"{feature_dir}specs/export/spec.md"
    design = f"{feature_dir}design.md"
    now = dt.datetime.now(dt.timezone.utc)
    t = lambda minutes_ago: now - dt.timedelta(minutes=minutes_ago)

    iter1 = artifact(t(170), branch, head, base, "specs", "REQUEST CHANGES", [
        finding("HIGH", "spec-completeness", "The export-limit requirement does not say what happens with a negative limit.", spec, 21),
        finding("MEDIUM", "design-gap", "design.md does not state the line ending; the csv module default (\\r\\n) would make exports diff noisily.", design, 12),
    ])
    if latest_verdict == AWA:
        latest_findings = [
            finding("LOW", "spec-completeness", "design.md says limit=0 exports only the header, but no spec scenario covers it.", spec, 25),
            finding("LOW", "documentation", "proposal.md Impact could note that the export shares its ordering with the console report.", f"{feature_dir}proposal.md", 14),
        ]
    else:
        latest_findings = []
    iter2 = artifact(t(140), branch, head, base, "specs", latest_verdict, latest_findings)
    code = artifact(t(20), branch, head, base, "code", "APPROVE", [])
    store = os.path.join(workdir, ".uf", "artifacts", "dispatch")
    for a in (iter1, iter2, code):
        write(os.path.join(store, a["payload"]["correlation_id"] + ".json"), a)

    entry = lambda a, at: {
        "verdict": a["payload"]["verdict"],
        "correlation_id": a["payload"]["correlation_id"],
        "finding_count": len(a["payload"]["findings"]),
        "finding_ids": [str(i + 1) for i in range(len(a["payload"]["findings"]))],
        "recorded_at": iso(at),
    }
    data: dict = {
        "tier": "openspec",
        "change_name": "csv-export",
        "workflow_tier": "openspec",
        "feature_dir": feature_dir,
        "spec-review": {
            "iterations": {"1": entry(iter1, t(170)), "2": entry(iter2, t(140))},
            "decisions": {"iteration": "1", "decisions": [
                {"finding_id": "1", "decision": "apply", "fix_reference": spec},
                {"finding_id": "2", "decision": "apply", "fix_reference": design},
            ]},
            "overrides": [],
        },
    }
    progress = os.path.join(workdir, ".uf", "progress", key)
    if latest_verdict == AWA:
        # The child's spec-review question gate: the human accepted the
        # advisories, and the implement checkpoint cites that decision.
        decision_id = str(uuid.uuid4())
        advisories = "\n".join(f"{i + 1}. [{f['severity']}] {f['description']} ({f['file']}:{f['line']})" for i, f in enumerate(latest_findings))
        write(os.path.join(progress, "human-decisions.json"), [{
            "decision_id": decision_id,
            "source": "question-tool",
            "question": f"Spec review iteration 2 returned {AWA} with {len(latest_findings)} advisories:\n{advisories}\nHow do you want to proceed?",
            "answer": "Accept advisories & proceed",
            "recorded_at": iso(t(135)),
        }], private=True)
        data["human_decision_ref"] = decision_id
    write(os.path.join(progress, "uf.unleash.json"), {
        "command": "uf.unleash",
        "branch": branch,
        "key": key,
        "current_step": "code-review",
        "completed_steps": ["branch-safety-gate", "resumability-detection", "spec-review", "implement", "code-review"],
        "data": data,
        "created_at": iso(t(180)),
        "updated_at": iso(t(20)),
    }, private=True)


if __name__ == "__main__":
    main()
