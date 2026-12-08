#!/usr/bin/env python3
"""Atom build tooling.

  python tools/atom.py guard check | install [--force]
  python tools/atom.py onboard --client NAME --project NAME [options]
  python tools/atom.py add-project --client SLUG --project NAME [options]
  python tools/atom.py spec show | sync | check | assemble | split
  python tools/atom.py backlog check

Run any command with -h for its options. On macOS use python3.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from atomtools import gitutil  # noqa: E402


def _root() -> Path:
    return gitutil.repo_root(Path(__file__).resolve().parent)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="atom", description="Atom build tooling")
    commands = parser.add_subparsers(dest="command", required=True)

    guard = commands.add_parser("guard", help="keep .local directories out of git")
    guard_commands = guard.add_subparsers(dest="action", required=True)
    guard_commands.add_parser("check", help="verify ignore rules, index, hooks, and disk encryption")
    install = guard_commands.add_parser("install", help="install the tracked git hooks")
    install.add_argument("--force", action="store_true", help="back up and replace a foreign hook")

    extensions = []
    for name in ("onboard", "spec", "backlog"):
        try:
            module = __import__(f"atomtools.{name}", fromlist=["register"])
        except ImportError:
            continue
        module.register(commands)
        extensions.append(module)

    args = parser.parse_args(argv)
    try:
        root = _root()
        if args.command == "guard":
            from atomtools import guard as guard_module
            if args.action == "check":
                return guard_module.cli_check(root)
            return guard_module.cli_install(root, args.force)
        for module in extensions:
            if args.command in module.COMMANDS:
                return module.dispatch(root, args)
    except gitutil.GitError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    parser.error(f"unknown command {args.command}")
    return 2


if __name__ == "__main__":
    sys.exit(main())
