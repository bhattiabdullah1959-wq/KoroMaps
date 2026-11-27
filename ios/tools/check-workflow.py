#!/usr/bin/env python3
"""Check that the iOS workflow keeps one asset gate, and that the archive waits for it.

The icon and launch-colour check belongs to the asset-check job. unsigned-ipa must declare
`needs: asset-check` and must not run the tool itself: the jobs otherwise run in parallel,
so a failing gate still buys a macOS runner and ships a stale icon.

    python3 ios/tools/check-workflow.py            # check the workflow in this repo
    python3 ios/tools/check-workflow.py PATH       # check another file

Exits 1 and lists every problem found, or 0 when the gate's place is intact.
"""

from __future__ import annotations

import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
WORKFLOW = REPO / ".github" / "workflows" / "ios-ipa.yml"
TOOL = "make-app-icon.py"
ASSET_JOB = "asset-check"
ARCHIVE_JOB = "unsigned-ipa"


def shown(path: Path) -> str:
    """A path relative to the repo when it is inside it, so CI logs stay readable."""
    resolved = path.resolve()
    try:
        return str(resolved.relative_to(REPO))
    except ValueError:
        return str(resolved)


def problems(workflow: dict, path: Path) -> list[str]:
    """Every way the gate's placement has gone wrong, as sentences."""
    found: list[str] = []
    jobs = workflow.get("jobs")
    if not isinstance(jobs, dict):
        return [f"{shown(path)} declares no jobs, so there is no gate to place"]
    for name in (ASSET_JOB, ARCHIVE_JOB):
        if name not in jobs:
            found.append(f"{shown(path)} has no {name} job; the gate needs both jobs")
    if found:
        return found

    asset, archive = jobs[ASSET_JOB], jobs[ARCHIVE_JOB]

    def steps_of(job: dict) -> list[dict]:
        return [step for step in job.get("steps") or [] if isinstance(step, dict)]

    def runs(job: dict, needle: str) -> bool:
        return any(needle in str(step.get("run", "")) for step in steps_of(job))

    if "if" in asset:
        found.append(
            f"{ASSET_JOB} runs conditionally ({asset['if']}), so some events skip the gate; "
            "it must run on every event for the archive to rely on it"
        )
    for flag in ("--check", "--self-test"):
        if not runs(asset, flag):
            found.append(f"{ASSET_JOB} never runs the tool with {flag}, so that rule is unguarded")
    if runs(archive, TOOL):
        found.append(
            f"{ARCHIVE_JOB} runs {TOOL} itself; the gate lives in {ASSET_JOB} only, and a second "
            "copy drifts from the first"
        )
    if any("setup-python" in str(step.get("uses", "")) for step in steps_of(archive)):
        found.append(f"{ARCHIVE_JOB} sets up Python, which only existed to run the duplicated gate")
    needs = archive.get("needs")
    needs = [needs] if isinstance(needs, str) else list(needs or [])
    if ASSET_JOB not in needs:
        found.append(
            f"{ARCHIVE_JOB} does not declare needs: {ASSET_JOB}, so it archives in parallel with "
            "the gate and a stale icon still costs a macOS runner"
        )
    if "refs/tags/" not in str(archive.get("if", "")):
        found.append(f"{ARCHIVE_JOB} lost its tags-or-manual guard, so pull requests would book macOS minutes")
    return found


def main(argv: list[str]) -> int:
    if any(flag in argv for flag in ("-h", "--help")):
        print(__doc__.strip())
        return 0
    path = Path(argv[0]) if argv else WORKFLOW
    if not path.is_file():
        print(f"FAILED: {path} does not exist")
        return 1
    try:
        import yaml
    except ModuleNotFoundError:
        print("FAILED: PyYAML is required (python -m pip install pyyaml)")
        return 1
    try:
        workflow = yaml.safe_load(path.read_text(encoding="utf-8"))
    except yaml.YAMLError as error:
        print(f"FAILED: {shown(path)} is not valid YAML: {error}")
        return 1
    found = problems(workflow if isinstance(workflow, dict) else {}, path)
    if not found:
        print(f"ok: {shown(path)} keeps one asset gate in {ASSET_JOB}, and {ARCHIVE_JOB} waits for it")
        return 0
    print(f"FAILED: {len(found)} problem(s) with where the asset gate lives")
    for problem in found:
        print(f"  - {problem}")
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
