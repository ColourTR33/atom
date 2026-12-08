"""Minimal, comment-preserving edits to the Atom manifest YAML files.

Only handles what the manifests use: nested mappings indented by spaces,
scalar values, flow lists, and trailing comments. Every string is written
double-quoted, so a code such as 00008942 stays a string (a bare 00008942
is an octal integer under YAML 1.1). See Requirement 21 criteria 17 to 22.
"""
from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, Tuple

PLACEHOLDER = "<TO COMPLETE>"
_KEY_LINE = re.compile(r"^(?P<indent> *)(?P<key>[A-Za-z0-9_]+):(?P<rest>.*)$")
_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def quote(text: str) -> str:
    escaped = text.replace("\\", "\\\\").replace('"', '\\"')
    escaped = escaped.replace("\n", "\\n").replace("\r", "\\r").replace("\t", "\\t")
    escaped = _CONTROL.sub(lambda m: "\\x%02x" % ord(m.group()), escaped)
    return f'"{escaped}"'


def render(value: Any) -> str:
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        return repr(value)
    if isinstance(value, str):
        return quote(value)
    if isinstance(value, (list, tuple)):
        return "[" + ", ".join(render(v) for v in value) + "]"
    raise TypeError(f"cannot render {type(value).__name__} as YAML")


def _split_value(rest: str) -> Tuple[str, str]:
    """Split the text after 'key:' into (value, trailing comment with its spacing)."""
    body = rest.lstrip(" ")
    if body.startswith('"'):
        i = 1
        while i < len(body):
            if body[i] == "\\":
                i += 2
                continue
            if body[i] == '"':
                return body[: i + 1], body[i + 1:]
            i += 1
        return body, ""
    match = re.search(r"\s#", body)
    if match:
        return body[: match.start()].rstrip(), body[match.start():]
    return body.rstrip(), ""


def _unquote(value: str) -> str:
    out, i = [], 1
    while i < len(value) - 1:
        ch = value[i]
        if ch == "\\":
            nxt = value[i + 1]
            if nxt == "x":
                out.append(chr(int(value[i + 2:i + 4], 16)))
                i += 4
                continue
            out.append({"n": "\n", "r": "\r", "t": "\t"}.get(nxt, nxt))
            i += 2
            continue
        out.append(ch)
        i += 1
    return "".join(out)


def _entries(lines: List[str]):
    """Yield (index, dotted_path, indent, key, value, comment) for each key line."""
    stack: List[Tuple[int, str]] = []
    for index, line in enumerate(lines):
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        match = _KEY_LINE.match(line)
        if not match:
            continue
        indent = len(match.group("indent"))
        while stack and stack[-1][0] >= indent:
            stack.pop()
        key = match.group("key")
        path = ".".join([k for _, k in stack] + [key])
        value, comment = _split_value(match.group("rest"))
        stack.append((indent, key))
        yield index, path, indent, key, value, comment


def parse_scalar(value: str) -> Any:
    if value.startswith('"') and value.endswith('"') and len(value) >= 2:
        return _unquote(value)
    if value in ("", "null", "~"):
        return None
    if value in ("true", "false"):
        return value == "true"
    return value  # left raw: an unquoted value the caller may need to reject


def read(text: str) -> Dict[str, Tuple[Any, str]]:
    """Map each dotted key path to (parsed value, raw value text)."""
    lines = text.split("\n")
    return {path: (parse_scalar(value), value)
            for _, path, _, _, value, _ in _entries(lines)}


def set_values(text: str, updates: Dict[str, Any]) -> str:
    """Return text with each dotted path set to its rendered value.

    Raises KeyError for a path the document does not contain, so a typo in a
    field name fails loudly instead of being ignored.
    """
    lines = text.split("\n")
    found = set()
    drop: set = set()
    for index, path, indent, key, value, comment in list(_entries(lines)):
        if path not in updates:
            continue
        found.add(path)
        lines[index] = f"{' ' * indent}{key}: {render(updates[path])}{comment}"
        # A value replaced on the key line supersedes any block-list items below it.
        j = index + 1
        while j < len(lines):
            stripped = lines[j].lstrip(" ")
            if stripped.startswith("- ") and len(lines[j]) - len(stripped) >= indent:
                drop.add(j)
                j += 1
                continue
            break
    missing = set(updates) - found
    if missing:
        raise KeyError("manifest has no key: " + ", ".join(sorted(missing)))
    return "\n".join(line for i, line in enumerate(lines) if i not in drop)


def placeholders(text: str) -> List[str]:
    """Dotted paths whose value is still the template placeholder."""
    return [path for path, (value, _) in read(text).items() if value == PLACEHOLDER]


def unquoted_strings(text: str, paths: List[str]) -> List[str]:
    """Paths among `paths` whose value is not written as a quoted string."""
    values = read(text)
    return [p for p in paths if p in values and values[p][0] is not None
            and not values[p][1].startswith('"')]


def get(text: str, path: str) -> Optional[Any]:
    entry = read(text).get(path)
    return entry[0] if entry else None
