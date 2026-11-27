#!/usr/bin/env python3
"""Check that the iOS workflow keeps one asset gate, and that the archive waits for it.

The icon and launch-colour check belongs to the asset-check job. unsigned-ipa must declare
`needs: asset-check` and must not run the tool itself: the jobs otherwise run in parallel,
so a failing gate still buys a macOS runner and ships a stale icon.

    python3 ios/tools/check-workflow.py              # check the workflow in this repo
    python3 ios/tools/check-workflow.py --self-test  # prove the check's rules on fixtures
    python3 ios/tools/check-workflow.py PATH         # check another file

Exits 1 and lists every problem found, or 0 when the gate's place is intact.
"""

from __future__ import annotations

import copy
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
WORKFLOW = REPO / ".github" / "workflows" / "ios-ipa.yml"
TOOL = "make-app-icon.py"
GUARD = "check-workflow.py"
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

    def run_lines(job: dict) -> list[str]:
        return [line for step in steps_of(job) for line in str(step.get("run", "")).splitlines()]

    def runs(job: dict, needle: str) -> bool:
        return any(needle in line for line in run_lines(job))

    def runs_tool_with(job: dict, flag: str) -> bool:
        """The flag has to sit on a line that runs the tool.

        Matching the flag anywhere in the job lets another step satisfy the rule: the
        workflow check's own `--self-test` would stand in for the icon tool's, and a
        dropped flag would go unreported.
        """
        return any(TOOL in line and flag in line for line in run_lines(job))

    if "if" in asset:
        found.append(
            f"{ASSET_JOB} runs conditionally ({asset['if']}), so some events skip the gate; "
            "it must run on every event for the archive to rely on it"
        )
    for flag in ("--check", "--self-test"):
        if not runs_tool_with(asset, flag):
            found.append(f"{ASSET_JOB} never runs the tool with {flag}, so that rule is unguarded")
    # This script's own invocation is part of the gate it guards: delete the line and the
    # workflow goes unchecked while every test of the other rules still passes.
    guard_lines = [line.strip() for line in run_lines(asset) if GUARD in line]
    if not any(line.endswith("--self-test") for line in guard_lines):
        found.append(
            f"{ASSET_JOB} never runs {GUARD} --self-test, so the cases that prove this check "
            "could be deleted without anything noticing"
        )
    if not any(not line.endswith("--self-test") for line in guard_lines):
        found.append(f"{ASSET_JOB} never runs {GUARD} itself, so the workflow would go unchecked")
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


def self_test() -> list[str]:
    """Prove the gate check's own rules, on fixtures built from this repo's workflow.

    Each case is the real workflow with one thing broken, and asserts the whole message
    that must come back: a case fails when that message is missing, when it differs, or
    when anything else is reported too. The messages name the real file because that is
    the file the check describes, whether the spec came from disk or from a fixture.
    """
    try:
        import yaml
    except ModuleNotFoundError:
        print("FAILED: PyYAML is required (python -m pip install pyyaml)")
        return ["PyYAML"]

    where = shown(WORKFLOW)
    try:
        base = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError) as error:
        print(f"  FAIL fixtures: {where} could not be read: {error}")
        return ["fixtures"]

    failures: list[str] = []

    def broken(change) -> dict:
        spec = copy.deepcopy(base)
        change(spec["jobs"])
        return spec

    def drop_needs(jobs: dict) -> None:
        jobs[ARCHIVE_JOB].pop("needs", None)

    def duplicate_step(jobs: dict) -> None:
        jobs[ARCHIVE_JOB]["steps"].insert(1, {"name": "Check", "run": f"python ios/tools/{TOOL} --check"})

    def drop_self_test(jobs: dict) -> None:
        for step in jobs[ASSET_JOB]["steps"]:
            step["run"] = str(step.get("run", "")).replace(f"python ios/tools/{TOOL} --self-test", "")

    def make_conditional(jobs: dict) -> None:
        jobs[ASSET_JOB]["if"] = "github.event_name == 'push'"

    def delete_archive(jobs: dict) -> None:
        del jobs[ARCHIVE_JOB]

    def readd_python(jobs: dict) -> None:
        jobs[ARCHIVE_JOB]["steps"].insert(1, {"name": "Python", "uses": "actions/setup-python@v5"})

    def drop_tag_guard(jobs: dict) -> None:
        jobs[ARCHIVE_JOB]["if"] = "always()"

    def drop_guard_self_test(jobs: dict) -> None:
        for step in jobs[ASSET_JOB]["steps"]:
            run = str(step.get("run", ""))
            step["run"] = run.replace(f"python ios/tools/{GUARD} --self-test", "").rstrip()

    def drop_guard_run(jobs: dict) -> None:
        """Remove the bare check, keeping the --self-test line."""
        for step in jobs[ASSET_JOB]["steps"]:
            run = str(step.get("run", ""))
            kept = [
                line
                for line in run.splitlines()
                if not (f"ios/tools/{GUARD}" in line and "--self-test" not in line)
            ]
            step["run"] = "\n".join(kept)

    def case(name: str, expected: str | None, change=None) -> None:
        spec = copy.deepcopy(base) if change is None else broken(change)
        found = problems(spec, WORKFLOW)
        passed = found == ([] if expected is None else [expected])
        wanted = "no problems" if expected is None else repr(expected)
        print(f"  {'ok' if passed else 'FAIL'} {name}: wanted {wanted}, got {found or 'no problems'}")
        if not passed:
            failures.append(name)

    case("intact workflow passes", None)
    case(
        "dropped needs fails",
        f"{ARCHIVE_JOB} does not declare needs: {ASSET_JOB}, so it archives in parallel with "
        "the gate and a stale icon still costs a macOS runner",
        drop_needs,
    )
    case(
        "re-duplicated step fails",
        f"{ARCHIVE_JOB} runs {TOOL} itself; the gate lives in {ASSET_JOB} only, and a second "
        "copy drifts from the first",
        duplicate_step,
    )
    case(
        "dropped --self-test fails",
        f"{ASSET_JOB} never runs the tool with --self-test, so that rule is unguarded",
        drop_self_test,
    )
    case(
        "dropped the guard's --self-test fails",
        f"{ASSET_JOB} never runs {GUARD} --self-test, so the cases that prove this check "
        "could be deleted without anything noticing",
        drop_guard_self_test,
    )
    case(
        "dropped the bare guard run fails",
        f"{ASSET_JOB} never runs {GUARD} itself, so the workflow would go unchecked",
        drop_guard_run,
    )
    case(
        "conditional gate fails",
        f"{ASSET_JOB} runs conditionally (github.event_name == 'push'), so some events skip the "
        "gate; it must run on every event for the archive to rely on it",
        make_conditional,
    )
    case("deleted archive job fails", f"{where} has no {ARCHIVE_JOB} job; the gate needs both jobs", delete_archive)
    case(
        "re-added Python setup fails",
        f"{ARCHIVE_JOB} sets up Python, which only existed to run the duplicated gate",
        readd_python,
    )
    case(
        "lost tags guard fails",
        f"{ARCHIVE_JOB} lost its tags-or-manual guard, so pull requests would book macOS minutes",
        drop_tag_guard,
    )
    return failures


def main(argv: list[str]) -> int:
    if any(flag in argv for flag in ("-h", "--help")):
        print(__doc__.strip())
        return 0
    if "--self-test" in argv:
        failures = self_test()
        if failures:
            print(f"FAILED: {len(failures)} self-test case(s) failed")
            return 1
        print("ok: self-test passed: each rule fires with its own message, and an intact workflow passes")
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
