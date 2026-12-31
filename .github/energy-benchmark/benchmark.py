"""Compare idle energy proxies of two packaged VS Code builds on macOS.

Adapted from the LVCE energy benchmark (lvce-editor/energy-benchmark): every
trial launches a build with a fresh profile on a small plain-text file, lets it
settle, then samples it with

    sudo powermetrics --samplers tasks --show-process-energy -i 1000

and sums the per-task values over the editor's processes. GitHub-hosted runners
expose no power counters, so these are proxies (Energy Impact, wakeups/s, CPU
%), not joules.

Unlike the editor comparison, both builds run on the same VM, alternating
which build goes first in each pair, so a result is a paired comparison. Values
are also split by Chromium process type, because timers live in the renderer.
"""
from __future__ import annotations

import argparse
import json
import math
import os
from pathlib import Path
import platform
import plistlib
import signal
import subprocess
import tempfile
import time

HERE = Path(__file__).resolve().parent
WINDOWS = HERE.parent.parent / ".tmp/windows"
TASK_RATE_KEYS = ("energy_impact", "cputime_ms_per_s", "intr_wakeups_per_s", "idle_wakeups_per_s")
FIXTURE = """Energy benchmark fixture.

This plain text file is opened by every build in the benchmark.
"""
SETTINGS = {
    "update.mode": "none",
    "telemetry.telemetryLevel": "off",
    "workbench.startupEditor": "none",
}


class TrialError(RuntimeError):
    pass


# ---------------------------------------------------------------- app bundle

def find_app(build_dir: Path) -> tuple[Path, Path]:
    # Absolute, because the editor is launched with the trial workspace as cwd.
    build_dir = build_dir.resolve()
    apps = sorted(build_dir.glob("*.app"))
    if len(apps) != 1:
        raise SystemExit(f"expected one .app in {build_dir}, found {[a.name for a in apps]}")
    app = apps[0]
    info = plistlib.loads((app / "Contents/Info.plist").read_bytes())
    executable = app / "Contents/MacOS" / info["CFBundleExecutable"]
    if not executable.exists():
        raise SystemExit(f"missing executable {executable}")
    return app, executable


# ---------------------------------------------------------------- processes

def parse_ps(text: str) -> list[tuple[int, int, str]]:
    """Parse ``ps -A -o pid=,ppid=,args=``."""
    rows = []
    for line in text.splitlines():
        fields = line.strip().split(None, 2)
        if len(fields) < 2:
            continue
        rows.append((int(fields[0]), int(fields[1]), fields[2] if len(fields) > 2 else ""))
    return rows


def process_role(args: str) -> str:
    """Chromium process type from the command line: main, renderer, gpu, utility:<sub-type>, ..."""
    role = "main"
    sub_type = ""
    for token in args.split():
        if token.startswith("--type="):
            role = token.split("=", 1)[1]
        elif token.startswith("--utility-sub-type="):
            sub_type = token.split("=", 1)[1]
    if role == "gpu-process":
        return "gpu"
    if role == "utility" and sub_type:
        return f"utility:{sub_type}"
    return role


def editor_processes(rows: list[tuple[int, int, str]], root_pid: int, app_path: str) -> dict[int, str]:
    """Descendants of ``root_pid`` plus any process running from the app bundle -> command line."""
    children: dict[int, list[int]] = {}
    commands = {}
    for pid, ppid, command in rows:
        children.setdefault(ppid, []).append(pid)
        commands[pid] = command
    result = {}
    stack = [root_pid] if root_pid in commands else []
    while stack:
        pid = stack.pop()
        if pid in result:
            continue
        result[pid] = commands.get(pid, "")
        stack.extend(children.get(pid, []))
    prefix = app_path.rstrip("/") + "/"
    for pid, command in commands.items():
        if command.startswith(prefix):
            result.setdefault(pid, command)
    return result


def snapshot(root_pid: int, app: Path) -> dict[int, str]:
    text = subprocess.run(["ps", "-A", "-ww", "-o", "pid=,ppid=,args="], capture_output=True, text=True, check=True).stdout
    return editor_processes(parse_ps(text), root_pid, str(app))


# ---------------------------------------------------------------- powermetrics

def split_plists(data: bytes) -> list[dict]:
    """powermetrics -f plist writes one plist document per sample, NUL separated."""
    return [plistlib.loads(chunk.strip()) for chunk in data.split(b"\x00") if chunk.strip()]


def _number(value) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise ValueError(f"non-numeric powermetrics value: {value!r}")
    return float(value)


def summarize(mean: dict[str, float]) -> dict[str, float]:
    return {
        "energyImpact": mean["energy_impact"],
        "cpuPercent": mean["cputime_ms_per_s"] / 10,
        "wakeupsPerSecond": mean["intr_wakeups_per_s"] + mean["idle_wakeups_per_s"],
        "interruptWakeupsPerSecond": mean["intr_wakeups_per_s"],
        "idleWakeupsPerSecond": mean["idle_wakeups_per_s"],
    }


def attribute_samples(samples: list[dict], roles: dict[int, str]) -> dict:
    """Mean over samples of the per-task rates summed over ``roles`` (pid -> role), in total and per role."""
    if not samples:
        raise ValueError("powermetrics produced no samples")
    totals = {key: 0.0 for key in TASK_RATE_KEYS}
    by_role: dict[str, dict[str, float]] = {}
    matched = 0
    for index, sample in enumerate(samples):
        tasks = sample.get("tasks")
        if not isinstance(tasks, list):
            raise ValueError(f"powermetrics sample {index} has no tasks")
        for task in tasks:
            role = roles.get(task.get("pid"))
            if role is None:
                continue
            matched += 1
            bucket = by_role.setdefault(role, {key: 0.0 for key in TASK_RATE_KEYS})
            for key in TASK_RATE_KEYS:
                if key not in task:
                    raise ValueError(f"powermetrics task {task.get('pid')} has no {key}")
                value = _number(task[key])
                totals[key] += value
                bucket[key] += value
    if not matched:
        raise ValueError("no powermetrics task matched the editor process tree")
    count = len(samples)
    return {
        "samples": count,
        "total": summarize({key: value / count for key, value in totals.items()}),
        "byRole": {role: summarize({key: value / count for key, value in bucket.items()})
                   for role, bucket in sorted(by_role.items())},
    }


# ---------------------------------------------------------------- trial

def windows() -> list[dict]:
    result = subprocess.run([str(WINDOWS)], capture_output=True, text=True, check=False)
    if result.returncode != 0:
        raise TrialError(f"window helper failed: {result.stderr.strip()}")
    return json.loads(result.stdout)


def wait_for_window(process, app: Path, timeout: float) -> dict:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if process.poll() is not None:
            raise TrialError(f"editor exited during startup ({process.returncode})")
        pids = snapshot(process.pid, app)
        for window in windows():
            if window["pid"] in pids and window["layer"] == 0 and window["width"] >= 400 and window["height"] >= 300:
                return window
        time.sleep(0.5)
    raise TrialError(f"no editor window appeared within {timeout} s")


def focus(pid: int) -> None:
    script = f'tell application "System Events" to set frontmost of (first process whose unix id is {pid}) to true'
    result = subprocess.run(["osascript", "-e", script], capture_output=True, text=True, check=False)
    if result.returncode != 0:
        raise TrialError(f"osascript failed: {result.stderr.strip()}")


def terminate(process) -> None:
    if not process:
        return
    for sig, timeout in ((signal.SIGTERM, 10), (signal.SIGKILL, 5)):
        try:
            os.killpg(process.pid, sig)
        except ProcessLookupError:
            return
        try:
            process.wait(timeout=timeout)
            return
        except subprocess.TimeoutExpired:
            continue


def screenshot(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["screencapture", "-x", str(path)], check=False, capture_output=True)


def measure(process, app: Path, seconds: int) -> dict:
    with tempfile.NamedTemporaryFile(prefix="powermetrics-", suffix=".plist", delete=False) as output:
        output_path = Path(output.name)
    seen: dict[int, str] = {}
    with output_path.open("wb") as sink:
        sampler = subprocess.Popen(
            ["sudo", "-n", "powermetrics", "--samplers", "tasks", "--show-process-energy",
             "-i", "1000", "-n", str(seconds), "-f", "plist"],
            stdout=sink, stderr=subprocess.PIPE)
        deadline = time.monotonic() + seconds + 30
        while sampler.poll() is None:
            if time.monotonic() > deadline:
                sampler.kill()
                raise TrialError("powermetrics did not finish")
            if process.poll() is not None:
                sampler.kill()
                raise TrialError(f"editor exited during measurement ({process.returncode})")
            seen.update(snapshot(process.pid, app))
            time.sleep(0.25)
        stderr = sampler.stderr.read().decode(errors="replace")
    if sampler.returncode != 0:
        raise TrialError(f"powermetrics failed ({sampler.returncode}): {stderr[-2000:]}")
    samples = split_plists(output_path.read_bytes())
    output_path.unlink()
    roles = {pid: process_role(command) for pid, command in seen.items()}
    result = attribute_samples(samples, roles)
    result["processes"] = {str(pid): {"role": roles[pid], "command": command[:300]}
                           for pid, command in sorted(seen.items())}
    return result


def trial(name: str, app: Path, executable: Path, settle: float, seconds: int, screens: Path, label: str,
          experiment: dict | None = None) -> dict:
    experiment = experiment or {}
    with tempfile.TemporaryDirectory(prefix=f"energy-{name}-") as directory:
        home = Path(directory)
        workspace = home / "workspace"
        workspace.mkdir()
        fixture = workspace / "energy.txt"
        fixture.write_text(FIXTURE)
        settings = home / "profile/User/settings.json"
        settings.parent.mkdir(parents=True)
        settings.write_text(json.dumps({**SETTINGS, **experiment.get("settings", {})}, indent=2) + "\n")
        command = [str(executable), "--user-data-dir", str(home / "profile"), "--extensions-dir", str(home / "extensions"),
                   "--disable-extensions", "--disable-workspace-trust", "--skip-welcome", "--skip-release-notes",
                   "--new-window", str(workspace)] + list(experiment.get("args", [])) + ([str(fixture)] if experiment.get("openFile", True) else [])
        stdout_path, stderr_path = home / "stdout.log", home / "stderr.log"
        process = None
        try:
            with stdout_path.open("w") as stdout, stderr_path.open("w") as stderr:
                process = subprocess.Popen(command, cwd=workspace, env={**os.environ, "ELECTRON_NO_ATTACH_CONSOLE": "1"},
                                           stdout=stdout, stderr=stderr, start_new_session=True)
            window = wait_for_window(process, app, timeout=90)
            focus(window["pid"])
            time.sleep(settle)
            focus(window["pid"])
            screenshot(screens / f"{label}-ready.png")
            result = measure(process, app, seconds)
            result["valid"] = True
            return result
        except (OSError, ValueError, TrialError, subprocess.SubprocessError) as error:
            screenshot(screens / f"{label}-error.png")
            return {"valid": False, "error": str(error),
                    "stdout": stdout_path.read_text(errors="replace")[-4000:] if stdout_path.exists() else "",
                    "stderr": stderr_path.read_text(errors="replace")[-4000:] if stderr_path.exists() else ""}
        finally:
            terminate(process)
            subprocess.run(["pkill", "-9", "-f", str(app)], check=False)
            time.sleep(3)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", type=Path, required=True, help="folder that contains the base .app")
    parser.add_argument("--candidate", type=Path, required=True, help="folder that contains the candidate .app")
    parser.add_argument("--base-ref", default="")
    parser.add_argument("--candidate-ref", default="")
    parser.add_argument("--pairs", type=int, default=5)
    parser.add_argument("--settle-seconds", type=float, default=30)
    parser.add_argument("--idle-seconds", type=int, default=120)
    parser.add_argument("--shard", type=int, default=1)
    parser.add_argument("--retries", type=int, default=1, help="extra attempts for an invalid trial")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--candidate-experiment", default="{}",
                        help='JSON applied to candidate trials only: {"settings": {...}, "openFile": bool}')
    args = parser.parse_args()
    if platform.system() != "Darwin":
        parser.error("powermetrics needs macOS")
    builds = {"base": find_app(args.base), "candidate": find_app(args.candidate)}
    candidate_experiment = json.loads(args.candidate_experiment)
    experiments = {"base": candidate_experiment if candidate_experiment.get("applyToBase") else {},
                   "candidate": candidate_experiment}
    screens = args.output.parent / f"screens-shard-{args.shard}"
    pairs = []
    consecutive_invalid = 0
    for index in range(args.pairs):
        # Alternate which build goes first, so drift on the VM does not favor one build.
        order = ["base", "candidate"] if (index + args.shard) % 2 == 0 else ["candidate", "base"]
        pair = {"pair": index + 1, "order": order}
        for name in order:
            app, executable = builds[name]
            for attempt in range(args.retries + 1):
                label = f"shard{args.shard}-pair{index + 1}-{name}-attempt{attempt + 1}"
                print(f"{label}: idle {args.idle_seconds} s", flush=True)
                result = trial(name, app, executable, args.settle_seconds, args.idle_seconds, screens, label, experiments[name])
                result["attempt"] = attempt + 1
                total = result.get("total", {})
                renderer = result.get("byRole", {}).get("renderer", {})
                print(json.dumps({"valid": result["valid"], "error": result.get("error"),
                                  "energyImpact": total.get("energyImpact"), "wakeups": total.get("wakeupsPerSecond"),
                                  "rendererWakeups": renderer.get("wakeupsPerSecond")}), flush=True)
                if result["valid"]:
                    break
            pair[name] = result
            consecutive_invalid = 0 if result["valid"] else consecutive_invalid + 1
            if consecutive_invalid >= 3:
                pairs.append(pair)
                args.output.parent.mkdir(parents=True, exist_ok=True)
                args.output.write_text(json.dumps({"shard": args.shard, "aborted": True, "pairs": pairs}, indent=2) + "\n")
                raise SystemExit("aborting: 3 trials in a row were invalid")
        pairs.append(pair)
    payload = {
        "shard": args.shard,
        "refs": {"base": args.base_ref, "candidate": args.candidate_ref},
        "candidateExperiment": experiments["candidate"],
        "apps": {name: str(app) for name, (app, _) in builds.items()},
        "protocol": {"settleSeconds": args.settle_seconds, "idleSeconds": args.idle_seconds, "pairs": args.pairs,
                     "sampler": "powermetrics --samplers tasks --show-process-energy -i 1000",
                     "attribution": "launched process tree plus processes running from the app bundle"},
        "host": {"platform": platform.platform(), "machine": platform.machine(), "cpuCount": os.cpu_count(),
                 "model": subprocess.run(["sysctl", "-n", "hw.model"], capture_output=True, text=True).stdout.strip()},
        "pairs": pairs,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, indent=2) + "\n")
    if not all(pair[name]["valid"] for pair in pairs for name in ("base", "candidate")):
        raise SystemExit("one or more trials were invalid")


if __name__ == "__main__":
    main()
