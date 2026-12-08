"""Work tracking: lint the backlog board and the story files.

  backlog check   validate docs/backlog/BACKLOG.md and docs/backlog/stories/*.yaml

The story structure follows the workspace rule: the required fields, in order,
are id, capability_ref, actor, trigger, as_is, friction, improvement_options,
and acceptance_criteria; value and notes are optional. Free-text fields are
quoted; the three list fields hold at least one item.
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path
from typing import Dict, List, Tuple

COMMANDS = {"backlog"}

BOARD = Path("docs/backlog/BACKLOG.md")
STORIES = Path("docs/backlog/stories")
STATUSES = {"todo", "doing", "blocked", "needs-decision", "done"}

REQUIRED = ["id", "capability_ref", "actor", "trigger", "as_is",
            "friction", "improvement_options", "acceptance_criteria"]
OPTIONAL = ["value", "notes"]
CANONICAL = REQUIRED + OPTIONAL
QUOTED = {"trigger", "as_is", "value", "notes"}
LISTS = {"friction", "improvement_options", "acceptance_criteria"}

ID_RE = re.compile(r"^STORY-\d+$")
CAP_RE = re.compile(r"^CAP-\d+-[a-z0-9]+(?:-[a-z0-9]+)*$")
ACTOR_RE = re.compile(r"^[a-z][a-z0-9_]*$")
BOARD_ID_RE = re.compile(r"^[A-Z]+-\d+$")
KEY_RE = re.compile(r"^([a-z_]+):(.*)$")


def _check_board(root: Path, problems: List[str]) -> None:
    path = root / BOARD
    if not path.is_file():
        problems.append(f"{BOARD.as_posix()}: not found")
        return
    seen: Dict[str, int] = {}
    rows = 0
    for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if not line.lstrip().startswith("|"):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) < 4 or not BOARD_ID_RE.match(cells[0]):
            continue
        rows += 1
        item_id, status = cells[0], cells[2]
        if status not in STATUSES:
            problems.append(f"{BOARD.as_posix()}:{n}: {item_id} has unknown status {status!r} "
                            f"(use one of {', '.join(sorted(STATUSES))})")
        if item_id in seen:
            problems.append(f"{BOARD.as_posix()}:{n}: duplicate id {item_id} (first at line {seen[item_id]})")
        seen[item_id] = n
    if rows == 0:
        problems.append(f"{BOARD.as_posix()}: no backlog rows found")


def _top_keys(text: str) -> List[Tuple[int, str, str]]:
    """Return (line_number, key, inline_value) for each indent-0 key line."""
    out = []
    for n, line in enumerate(text.splitlines(), 1):
        if line and line[0] not in " -#":
            m = KEY_RE.match(line)
            if m:
                out.append((n, m.group(1), m.group(2).strip()))
    return out


def _list_has_items(lines: List[str], key_line: int, next_line: int) -> bool:
    for line in lines[key_line:next_line - 1]:
        if re.match(r"^\s*-\s+\S", line):
            return True
    return False


def _strip_comment(value: str) -> str:
    in_quote = False
    for i, ch in enumerate(value):
        if ch == '"':
            in_quote = not in_quote
        elif ch == "#" and not in_quote and (i == 0 or value[i - 1] == " "):
            return value[:i].rstrip()
    return value


def _check_story(path: Path, rel: str, problems: List[str]) -> None:
    text = path.read_text(encoding="utf-8")
    lines = text.splitlines()
    keys = _top_keys(text)
    names = [k for _, k, _ in keys]
    known = [k for k in names if k in CANONICAL]

    for field in REQUIRED:
        if field not in names:
            problems.append(f"{rel}: missing required field {field!r}")
    ranks = [CANONICAL.index(k) for k in known]
    if ranks != sorted(ranks):
        problems.append(f"{rel}: fields out of order; expected {', '.join(CANONICAL)}")
    for k in names:
        if k not in CANONICAL:
            problems.append(f"{rel}: unexpected field {k!r}")

    index = {k: (n, v) for n, k, v in keys}
    key_lines = sorted(n for n, _, _ in keys)
    for n, key, value in keys:
        if key not in CANONICAL:
            continue
        value = _strip_comment(value)
        if key in QUOTED:
            if not (value.startswith('"') and value.endswith('"') and len(value) >= 2):
                problems.append(f"{rel}:{n}: {key} must be a quoted string")
        elif key in LISTS:
            if value:
                problems.append(f"{rel}:{n}: {key} must be a list, with items on the following lines")
            else:
                after = next((m for m in key_lines if m > n), len(lines) + 1)
                if not _list_has_items(lines, n, after):
                    problems.append(f"{rel}:{n}: {key} has no list items")

    if "id" in index and not ID_RE.match(index["id"][1]):
        problems.append(f"{rel}: id must look like STORY-<number>, found {index['id'][1]!r}")
    if "capability_ref" in index and not CAP_RE.match(index["capability_ref"][1]):
        problems.append(f"{rel}: capability_ref must look like CAP-<number>-<slug>, "
                        f"found {index['capability_ref'][1]!r}")
    if "actor" in index and not ACTOR_RE.match(index["actor"][1]):
        problems.append(f"{rel}: actor must be snake_case, found {index['actor'][1]!r}")


def check(root: Path) -> int:
    problems: List[str] = []
    _check_board(root, problems)

    story_dir = root / STORIES
    story_count = 0
    if not story_dir.is_dir():
        problems.append(f"{STORIES.as_posix()}: not found")
    else:
        ids: Dict[str, str] = {}
        for path in sorted(story_dir.glob("*.yaml")):
            story_count += 1
            rel = path.relative_to(root).as_posix()
            _check_story(path, rel, problems)
            first = _top_keys(path.read_text(encoding="utf-8"))
            sid = next((v for _, k, v in first if k == "id"), None)
            if sid:
                if sid in ids:
                    problems.append(f"{rel}: duplicate story id {sid} (also in {ids[sid]})")
                ids[sid] = rel

    for p in problems:
        print(f"FAIL {p}", file=sys.stderr)
    if not problems:
        print(f"backlog check: board and {story_count} stories are well-formed")
    return 1 if problems else 0


def register(commands) -> None:
    backlog = commands.add_parser("backlog", help="track work: backlog board and stories")
    sub = backlog.add_subparsers(dest="action", required=True)
    sub.add_parser("check", help="lint the backlog board and story files")


def dispatch(root: Path, args: argparse.Namespace) -> int:
    if args.action == "check":
        return check(root)
    print(f"error: unknown backlog action {args.action}", file=sys.stderr)
    return 2
