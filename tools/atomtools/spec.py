"""Spec segmentation: a lazy-load view of the big requirements and design docs.

The monolith specs under .kiro/specs/atom-assistant/ stay canonical: Kiro and
validate_spec_format read them there. This tool generates a segmented mirror
under docs/spec/ so a reader can load one slice instead of the whole file.

  spec split            regenerate fragments + index from the monolith specs
  spec check            verify the fragments and index still match the monolith
  spec list             show the module map and fragment sizes (reads the index only)
  spec show <selector>  print selected fragments (module, R<n>, R<a>-<b>, or fragment id)
  spec assemble [--write]  rebuild a monolith from its fragments; prove byte-identity

Losslessness: the fragments of a file concatenate, in index order, to bytes
identical to the monolith. `spec check` enforces it, so the mirror can never
drift silently from the canonical spec.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path
from typing import Dict, List, Optional, Tuple

COMMANDS = {"spec"}

SPEC_DIR = Path(".kiro/specs/atom-assistant")
OUT_DIR = Path("docs/spec")
MODULES_FILE = OUT_DIR / "modules.json"
INDEX_JSON = OUT_DIR / "index.json"
INDEX_MD = OUT_DIR / "index.md"
MONOLITHS = ("requirements.md", "design.md")

REQ_HEAD = re.compile(r"^### Requirement (\d+):\s*(.*)$")
H2_HEAD = re.compile(r"^## (.+?)\s*$")

# Boundary = (line_index, fragment_id, title, requirement_numbers)
Boundary = Tuple[int, str, str, List[int]]


class SpecError(RuntimeError):
    pass


def _slug(title: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")
    return s or "section"


def _req_boundaries(byte_lines: List[bytes]) -> List[Boundary]:
    out: List[Boundary] = [(0, "frontmatter", "Front matter (Introduction, Glossary)", [])]
    for i, bl in enumerate(byte_lines):
        line = bl.decode("utf-8", errors="replace")
        m = REQ_HEAD.match(line)
        if m:
            n = int(m.group(1))
            out.append((i, f"R{n}", f"Requirement {n}: {m.group(2).strip()}", [n]))
        elif line.startswith("## Capability Story Map"):
            out.append((i, "story-map", "Capability Story Map", []))
        elif line.startswith("## Assumptions and Open Questions"):
            out.append((i, "assumptions", "Assumptions and Open Questions", []))
    return out


def _design_boundaries(byte_lines: List[bytes]) -> List[Boundary]:
    out: List[Boundary] = [(0, "title", "Title", [])]
    for i, bl in enumerate(byte_lines):
        m = H2_HEAD.match(bl.decode("utf-8", errors="replace"))
        if m:
            out.append((i, _slug(m.group(1)), m.group(1).strip(), []))
    return out


def _file_name(monolith: str, fid: str) -> str:
    stem = "requirements" if monolith == "requirements.md" else "design"
    if re.fullmatch(r"R\d+", fid):
        return f"{stem}/R{int(fid[1:]):02d}.md"
    return f"{stem}/{fid}.md"


def _partition(raw: bytes, boundaries: List[Boundary]) -> List[dict]:
    byte_lines = raw.split(b"\n")
    offsets, acc = [], 0
    for bl in byte_lines:
        offsets.append(acc)
        acc += len(bl) + 1
    n = len(byte_lines)
    frags: List[dict] = []
    for idx, (start_line, fid, title, reqs) in enumerate(boundaries):
        end_line = boundaries[idx + 1][0] if idx + 1 < len(boundaries) else n
        start_off = offsets[start_line]
        end_off = offsets[end_line] if end_line < n else len(raw)
        frags.append({
            "id": fid, "title": title, "requirements": reqs,
            "start_line": start_line + 1, "end_line": end_line,
            "_content": raw[start_off:end_off],
        })
    return frags


def _fragments_for(monolith: str, raw: bytes) -> List[dict]:
    byte_lines = raw.split(b"\n")
    boundaries = (_req_boundaries if monolith == "requirements.md" else _design_boundaries)(byte_lines)
    return _partition(raw, boundaries)


def _read_monolith(root: Path, monolith: str) -> bytes:
    path = root / SPEC_DIR / monolith
    if not path.is_file():
        raise SpecError(f"monolith not found: {path}")
    return path.read_bytes()


def _load_modules(root: Path) -> Dict[str, dict]:
    path = root / MODULES_FILE
    if not path.is_file():
        return {}
    return json.loads(path.read_text(encoding="utf-8")).get("modules", {})


# ---- split -------------------------------------------------------------------

def split(root: Path) -> int:
    index: Dict[str, object] = {"generated_from": {}, "fragments": {}}
    written: List[Path] = []
    for monolith in MONOLITHS:
        raw = _read_monolith(root, monolith)
        index["generated_from"][monolith] = {
            "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest(),
        }
        entries = []
        for frag in _fragments_for(monolith, raw):
            rel = _file_name(monolith, frag["id"])
            target = root / OUT_DIR / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(frag["_content"])
            written.append(target.resolve())
            entries.append({
                "id": frag["id"], "file": rel, "title": frag["title"],
                "start_line": frag["start_line"], "end_line": frag["end_line"],
                "bytes": len(frag["_content"]), "requirements": frag["requirements"],
            })
        index["fragments"][monolith] = entries

    # Remove stale fragment files this run did not write.
    for stem in ("requirements", "design"):
        d = root / OUT_DIR / stem
        if d.is_dir():
            for existing in d.glob("*.md"):
                if existing.resolve() not in written:
                    existing.unlink()

    (root / INDEX_JSON).write_text(
        json.dumps(index, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    _write_index_md(root, index)
    total = sum(len(v) for v in index["fragments"].values())
    print(f"split: wrote {total} fragments to {OUT_DIR.as_posix()} from {len(MONOLITHS)} monolith specs")
    return 0


def _write_index_md(root: Path, index: dict) -> None:
    modules = _load_modules(root)
    lines = ["# Spec index", "",
             "Generated by `python tools/atom.py spec split`. Do not edit by hand;",
             "edit the monolith specs under `.kiro/specs/atom-assistant/` and re-split.",
             "", "Read one slice with `python tools/atom.py spec show <selector>`,",
             "or open a fragment file directly.", ""]
    if modules:
        lines += ["## Modules", "", "| Module | Requirements | Design fragments |",
                  "|--------|--------------|------------------|"]
        for name, mod in modules.items():
            reqs = " ".join(f"R{n}" for n in mod.get("requirements", []))
            des = " ".join(mod.get("design", []))
            lines.append(f"| `{name}` | {reqs or '-'} | {des or '-'} |")
        lines.append("")
    for monolith, entries in index["fragments"].items():
        meta = index["generated_from"][monolith]
        lines += [f"## {monolith}  ({meta['bytes']:,} bytes)", "",
                  "| Fragment | Lines | Bytes | Title |",
                  "|----------|-------|-------|-------|"]
        for e in entries:
            lines.append(f"| `{e['id']}` | {e['start_line']}-{e['end_line']} | "
                         f"{e['bytes']:,} | {e['title']} |")
        lines.append("")
    (root / INDEX_MD).write_text("\n".join(lines), encoding="utf-8")


# ---- check -------------------------------------------------------------------

def check(root: Path) -> int:
    problems: List[str] = []
    if not (root / INDEX_JSON).is_file():
        print("check: no index; run `python tools/atom.py spec split`", file=sys.stderr)
        return 1
    index = json.loads((root / INDEX_JSON).read_text(encoding="utf-8"))
    for monolith in MONOLITHS:
        raw = _read_monolith(root, monolith)
        expected = _fragments_for(monolith, raw)
        # Losslessness: fragments concatenate to the monolith.
        if b"".join(f["_content"] for f in expected) != raw:
            problems.append(f"{monolith}: fragments do not reassemble to the monolith (internal error)")
        # Freshness: on-disk fragments equal a fresh split.
        recorded = {e["id"]: e for e in index["fragments"].get(monolith, [])}
        if set(recorded) != {f["id"] for f in expected}:
            problems.append(f"{monolith}: index fragment set differs from the monolith; run `spec split`")
        for frag in expected:
            rel = _file_name(monolith, frag["id"])
            target = root / OUT_DIR / rel
            if not target.is_file():
                problems.append(f"{monolith}: missing fragment file {rel}; run `spec split`")
            elif target.read_bytes() != frag["_content"]:
                problems.append(f"{monolith}: {rel} differs from the monolith; run `spec split`")
        meta = index["generated_from"].get(monolith, {})
        if meta.get("sha256") != hashlib.sha256(raw).hexdigest():
            problems.append(f"{monolith}: index checksum is stale; run `spec split`")

    req_ids = [e["id"] for e in index["fragments"].get("requirements.md", [])
               if re.fullmatch(r"R\d+", e["id"])]
    numbers = sorted(int(i[1:]) for i in req_ids)
    if numbers != list(range(1, len(numbers) + 1)):
        problems.append(f"requirements.md: expected a contiguous R1.. set, found {numbers}")

    for p in problems:
        print(f"FAIL {p}", file=sys.stderr)
    if not problems:
        print(f"check: fragments match the monolith specs; {len(numbers)} requirements, lossless")
    return 1 if problems else 0


# ---- show / list -------------------------------------------------------------

def _resolve(index: dict, modules: dict, selector: str) -> List[Tuple[str, str]]:
    """Return ordered (monolith, fragment_id) pairs for one selector."""
    req_by_num = {tuple(e["requirements"]): e["id"]
                  for e in index["fragments"]["requirements.md"] if e["requirements"]}
    if selector in modules:
        out: List[Tuple[str, str]] = []
        for n in modules[selector].get("requirements", []):
            fid = req_by_num.get((n,))
            if fid:
                out.append(("requirements.md", fid))
        for did in modules[selector].get("design", []):
            out.append(("design.md", did))
        return out
    m = re.fullmatch(r"[Rr](\d+)(?:\s*(?:-|\.\.)\s*[Rr]?(\d+))?", selector)
    if m:
        lo = int(m.group(1))
        hi = int(m.group(2)) if m.group(2) else lo
        return [("requirements.md", f"R{n}") for n in range(lo, hi + 1)]
    for monolith, entries in index["fragments"].items():
        for e in entries:
            if e["id"] == selector:
                return [(monolith, selector)]
    raise SpecError(f"unknown selector: {selector}")


def show(root: Path, selectors: List[str], files_only: bool) -> int:
    if not (root / INDEX_JSON).is_file():
        raise SpecError("no index; run `python tools/atom.py spec split`")
    index = json.loads((root / INDEX_JSON).read_text(encoding="utf-8"))
    modules = _load_modules(root)
    by_id = {(m, e["id"]): e for m, entries in index["fragments"].items() for e in entries}
    seen, chosen = set(), []
    for selector in selectors:
        for key in _resolve(index, modules, selector):
            if key not in seen:
                seen.add(key)
                chosen.append(key)
    total = 0
    for monolith, fid in chosen:
        entry = by_id[(monolith, fid)]
        rel = entry["file"]
        total += entry["bytes"]
        if files_only:
            print((OUT_DIR / rel).as_posix())
            continue
        text = (root / OUT_DIR / rel).read_text(encoding="utf-8")
        print(f"<!-- {monolith} :: {fid} :: lines {entry['start_line']}-{entry['end_line']} "
              f":: {entry['bytes']} bytes :: {(OUT_DIR / rel).as_posix()} -->")
        print(text.rstrip("\n"))
        print()
    print(f"<!-- shown: {len(chosen)} fragment(s), {total:,} bytes -->")
    return 0


def list_modules(root: Path) -> int:
    if not (root / INDEX_JSON).is_file():
        raise SpecError("no index; run `python tools/atom.py spec split`")
    index = json.loads((root / INDEX_JSON).read_text(encoding="utf-8"))
    modules = _load_modules(root)
    req_bytes = {e["id"]: e["bytes"] for e in index["fragments"]["requirements.md"]}
    des_bytes = {e["id"]: e["bytes"] for e in index["fragments"]["design.md"]}
    if not modules:
        print("no modules.json; fragments exist but no module map is defined")
    covered = set()
    for name, mod in modules.items():
        reqs = mod.get("requirements", [])
        covered.update(reqs)
        size = sum(req_bytes.get(f"R{n}", 0) for n in reqs)
        size += sum(des_bytes.get(d, 0) for d in mod.get("design", []))
        reqtxt = ",".join(f"R{n}" for n in reqs) or "-"
        print(f"{name:14} {size:>7,} bytes  reqs={reqtxt}  design={' '.join(mod.get('design', [])) or '-'}")
    all_nums = {n for e in index["fragments"]["requirements.md"] for n in e["requirements"]}
    missing = sorted(all_nums - covered)
    if missing:
        print(f"note: requirements in no module: {', '.join('R%d' % n for n in missing)}")
    full = index["generated_from"]
    print(f"\nmonolith totals: requirements.md {full['requirements.md']['bytes']:,} bytes, "
          f"design.md {full['design.md']['bytes']:,} bytes")
    return 0


# ---- assemble ----------------------------------------------------------------

def assemble(root: Path, write: bool) -> int:
    if not (root / INDEX_JSON).is_file():
        raise SpecError("no index; run `python tools/atom.py spec split`")
    index = json.loads((root / INDEX_JSON).read_text(encoding="utf-8"))
    ok = True
    for monolith, entries in index["fragments"].items():
        rebuilt = b"".join((root / OUT_DIR / e["file"]).read_bytes() for e in entries)
        current = _read_monolith(root, monolith)
        if write:
            (root / SPEC_DIR / monolith).write_bytes(rebuilt)
            print(f"assemble: wrote {monolith} ({len(rebuilt):,} bytes) from fragments")
        elif rebuilt == current:
            print(f"assemble: {monolith} is byte-identical to its fragments ({len(rebuilt):,} bytes)")
        else:
            ok = False
            print(f"FAIL assemble: {monolith} differs from its fragments; run `spec split` or `spec assemble --write`",
                  file=sys.stderr)
    return 0 if ok else 1


# ---- cli ---------------------------------------------------------------------

def register(commands) -> None:
    spec = commands.add_parser("spec", help="lazy-load view of the big spec docs")
    sub = spec.add_subparsers(dest="action", required=True)
    sub.add_parser("split", help="regenerate fragments + index from the monolith specs")
    sub.add_parser("check", help="verify fragments and index match the monolith specs")
    sub.add_parser("list", help="list modules and fragment sizes")
    sh = sub.add_parser("show", help="print selected spec fragments")
    sh.add_argument("selector", nargs="+", help="module, R<n>, R<a>-<b>, or fragment id")
    sh.add_argument("--files", action="store_true", help="print fragment paths, not contents")
    asm = sub.add_parser("assemble", help="rebuild a monolith from fragments; verify byte-identity")
    asm.add_argument("--write", action="store_true", help="overwrite the monolith with the result")


def dispatch(root: Path, args: argparse.Namespace) -> int:
    try:
        if args.action == "split":
            return split(root)
        if args.action == "check":
            return check(root)
        if args.action == "list":
            return list_modules(root)
        if args.action == "show":
            return show(root, args.selector, args.files)
        if args.action == "assemble":
            return assemble(root, args.write)
    except SpecError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    raise SpecError(f"unknown spec action {args.action}")
