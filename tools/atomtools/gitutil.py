"""Thin wrappers around the git command line."""
from __future__ import annotations

import re
import subprocess
from pathlib import Path

# A path component named exactly ".local", at any depth. Mirrors the hooks.
LOCAL_PATH_RE = re.compile(r"(^|/)\.local(/|$)")


class GitError(RuntimeError):
    pass


def run(args: list[str], cwd: Path, check: bool = True) -> subprocess.CompletedProcess:
    proc = subprocess.run(["git", *args], cwd=str(cwd), capture_output=True)
    if check and proc.returncode != 0:
        message = proc.stderr.decode("utf-8", errors="replace").strip()
        raise GitError(f"git {' '.join(args)} failed: {message}")
    return proc


def repo_root(start: Path) -> Path:
    proc = run(["rev-parse", "--show-toplevel"], start, check=False)
    if proc.returncode != 0:
        raise GitError(f"{start} is not inside a git work tree")
    return Path(proc.stdout.decode("utf-8").strip())


def hooks_dir(root: Path) -> Path:
    """The effective hooks directory, honouring core.hooksPath when it is set."""
    out = run(["rev-parse", "--git-path", "hooks"], root).stdout.decode("utf-8").strip()
    path = Path(out)
    return path if path.is_absolute() else (root / path)


def tracked_local_paths(root: Path) -> list[str]:
    """Paths in the index (tracked or staged) that sit inside a .local directory."""
    out = run(["ls-files", "-z"], root).stdout.decode("utf-8", errors="replace")
    return [p for p in out.split("\0") if p and LOCAL_PATH_RE.search(p)]


def is_ignored(root: Path, relpath: str) -> bool:
    """True when the ignore rules exclude relpath. The path need not exist."""
    proc = run(["check-ignore", "-q", "--no-index", relpath], root, check=False)
    return proc.returncode == 0
