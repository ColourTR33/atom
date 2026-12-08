"""Egress guard: keeps every .local directory out of git.

Checks, in order:
  gitignore        every .local directory is matched by the ignore rules
  untracked        nothing inside a .local directory is tracked or staged
  hook:<name>      the tracked hook is installed, unmodified, at the effective hooks path
  disk-encryption  the volume holding the repo is encrypted (BitLocker or FileVault)

Disk encryption that is confirmed off blocks client writes (Requirement 21
criterion 5). An unknown state is reported as a warning.
"""
from __future__ import annotations

import os
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

from . import gitutil

HOOKS = ("pre-commit", "pre-push")
MARKER = b"atom-guard v1"
IGNORE_PROBES = (".kiro/.local/Clients/probe.txt", "any/depth/.local/probe.txt")


@dataclass
class Check:
    name: str
    ok: bool
    detail: str
    blocking: bool = True


def _lf(data: bytes) -> bytes:
    return data.replace(b"\r\n", b"\n")


def hook_source(root: Path, name: str) -> bytes:
    return _lf((root / "tools" / "git-hooks" / name).read_bytes())


def disk_encryption(path: Path) -> tuple[str, str]:
    """Return ("on" | "off" | "unknown", detail) for the volume holding path."""
    try:
        if os.name == "nt":
            drive = Path(path).resolve().drive or "C:"
            command = (
                "(New-Object -ComObject Shell.Application).NameSpace('%s')"
                ".Self.ExtendedProperty('System.Volume.BitLockerProtection')" % drive
            )
            out = subprocess.run(
                ["powershell", "-NoProfile", "-NonInteractive", "-Command", command],
                capture_output=True, text=True, timeout=30,
            ).stdout.strip()
            if out == "1":
                return "on", f"BitLocker is on for {drive}"
            if out == "2":
                return "off", f"BitLocker is off for {drive}"
            return "unknown", f"BitLocker state for {drive} not recognised (value {out!r})"
        if sys.platform == "darwin":
            out = subprocess.run(
                ["fdesetup", "status"], capture_output=True, text=True, timeout=30
            ).stdout.strip()
            if "FileVault is On" in out:
                return "on", "FileVault is on"
            if "FileVault is Off" in out:
                return "off", "FileVault is off"
            return "unknown", f"FileVault state not recognised ({out!r})"
    except (OSError, subprocess.SubprocessError) as exc:
        return "unknown", f"could not query disk encryption: {exc}"
    return "unknown", "disk encryption check is not implemented on this platform"


def run_checks(root: Path) -> list[Check]:
    checks: list[Check] = []

    missed = [p for p in IGNORE_PROBES if not gitutil.is_ignored(root, p)]
    checks.append(Check(
        "gitignore", not missed,
        "every .local directory is ignored" if not missed
        else "not ignored: " + ", ".join(missed) + " (add `.local/` to .gitignore)",
    ))

    tracked = gitutil.tracked_local_paths(root)
    checks.append(Check(
        "untracked", not tracked,
        "nothing inside .local is tracked or staged" if not tracked
        else "tracked or staged: " + ", ".join(tracked[:10])
        + (" ..." if len(tracked) > 10 else "")
        + " (remove from the index with: git rm --cached -r -- <path>)",
    ))

    hooks = gitutil.hooks_dir(root)
    for name in HOOKS:
        installed = hooks / name
        if not installed.exists():
            ok, detail = False, f"not installed at {installed} (run: python tools/atom.py guard install)"
        elif _lf(installed.read_bytes()) != hook_source(root, name):
            ok, detail = False, f"{installed} differs from tools/git-hooks/{name} (run: python tools/atom.py guard install)"
        else:
            ok, detail = True, f"installed at {installed}"
        checks.append(Check(f"hook:{name}", ok, detail))

    state, detail = disk_encryption(root)
    checks.append(Check("disk-encryption", state == "on", detail, blocking=(state == "off")))
    return checks


def blocking_failures(checks: list[Check]) -> list[Check]:
    return [c for c in checks if not c.ok and c.blocking]


def print_checks(checks: list[Check]) -> None:
    for c in checks:
        label = "ok  " if c.ok else ("FAIL" if c.blocking else "warn")
        print(f"{label} {c.name}: {c.detail}")


def install(root: Path, force: bool = False) -> bool:
    """Install the tracked hooks. Never overwrites a foreign hook unless forced."""
    hooks = gitutil.hooks_dir(root)
    hooks.mkdir(parents=True, exist_ok=True)
    ok = True
    for name in HOOKS:
        source = hook_source(root, name)
        target = hooks / name
        if target.exists():
            current = _lf(target.read_bytes())
            if current == source:
                print(f"ok   hook:{name}: already up to date at {target}")
                continue
            if MARKER not in current:
                if not force:
                    print(f"FAIL hook:{name}: {target} is a hook Atom did not install. "
                          f"Merge it by hand, or rerun with --force to back it up and replace it.")
                    ok = False
                    continue
                backup = target.with_name(name + ".pre-atom.bak")
                target.replace(backup)
                print(f"note hook:{name}: backed up the existing hook to {backup}")
        target.write_bytes(source)
        os.chmod(target, 0o755)
        print(f"ok   hook:{name}: installed at {target}")
    return ok


def cli_check(root: Path) -> int:
    checks = run_checks(root)
    print_checks(checks)
    return 1 if blocking_failures(checks) else 0


def cli_install(root: Path, force: bool) -> int:
    return 0 if install(root, force) else 1
