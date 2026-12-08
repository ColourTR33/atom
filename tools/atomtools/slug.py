"""Folder-name sanitization, exactly as Requirement 21 criteria 16 and 24 state it.

The product (Atom_Desktop, via atom-core) must produce the same slugs, so keep
this module and the spec in step.
"""
from __future__ import annotations

import re
from typing import Iterable

MAX_LEN = 64
_OTHER_RUN = re.compile(r"[^A-Za-z0-9_-]+")
_EDGE = ".-_"
WINDOWS_RESERVED = frozenset(
    ["CON", "PRN", "AUX", "NUL"]
    + [f"COM{i}" for i in range(1, 10)]
    + [f"LPT{i}" for i in range(1, 10)]
)


def sanitize(name: str, fallback: str) -> str:
    """Return a single safe path component of 1 to 64 characters."""
    slug = _OTHER_RUN.sub("-", name).strip(_EDGE)
    if len(slug) > MAX_LEN:
        slug = slug[:MAX_LEN].rstrip(_EDGE)
    if not slug or slug in (".", "..") or slug.upper() in WINDOWS_RESERVED:
        slug = fallback
    return slug


def resolve_collision(slug: str, taken: Iterable[str]) -> str:
    """Append -2, -3, ... (truncating first) until the name is unused.

    Comparison ignores letter case, because Windows and macOS volumes do.
    """
    used = {name.lower() for name in taken}
    if slug.lower() not in used:
        return slug
    n = 2
    while True:
        suffix = f"-{n}"
        candidate = slug[: MAX_LEN - len(suffix)] + suffix
        if candidate.lower() not in used:
            return candidate
        n += 1
