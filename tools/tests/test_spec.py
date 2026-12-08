"""Tests for spec segmentation: losslessness, coverage, drift detection, show."""
from __future__ import annotations

import io
import shutil
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path

TOOLS = Path(__file__).resolve().parents[1]
REPO = TOOLS.parent
sys.path.insert(0, str(TOOLS))

from atomtools import spec  # noqa: E402


class SpecTest(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = Path(tempfile.mkdtemp(prefix="atom-spec-"))
        (self.tmp / spec.SPEC_DIR).mkdir(parents=True)
        for name in spec.MONOLITHS:
            shutil.copy(REPO / spec.SPEC_DIR / name, self.tmp / spec.SPEC_DIR / name)
        (self.tmp / spec.OUT_DIR).mkdir(parents=True)
        shutil.copy(REPO / spec.MODULES_FILE, self.tmp / spec.MODULES_FILE)

    def tearDown(self) -> None:
        shutil.rmtree(self.tmp, ignore_errors=True)

    def run_show(self, *selectors: str) -> str:
        buffer = io.StringIO()
        with redirect_stdout(buffer):
            spec.show(self.tmp, list(selectors), files_only=False)
        return buffer.getvalue()

    def test_split_is_lossless_for_both_monoliths(self) -> None:
        self.assertEqual(spec.split(self.tmp), 0)
        for name in spec.MONOLITHS:
            raw = (self.tmp / spec.SPEC_DIR / name).read_bytes()
            frags = spec._fragments_for(name, raw)
            on_disk = b"".join(
                (self.tmp / spec.OUT_DIR / spec._file_name(name, f["id"])).read_bytes()
                for f in frags
            )
            self.assertEqual(on_disk, raw, f"{name} fragments are not byte-identical")
        self.assertEqual(spec.assemble(self.tmp, write=False), 0)

    def test_every_requirement_appears_exactly_once(self) -> None:
        spec.split(self.tmp)
        raw = (self.tmp / spec.SPEC_DIR / "requirements.md").read_bytes()
        numbers = sorted(n for f in spec._fragments_for("requirements.md", raw)
                         for n in f["requirements"])
        self.assertEqual(numbers, list(range(1, 25)))

    def test_check_passes_then_detects_fragment_drift(self) -> None:
        spec.split(self.tmp)
        self.assertEqual(spec.check(self.tmp), 0)
        victim = self.tmp / spec.OUT_DIR / "requirements" / "R05.md"
        victim.write_bytes(victim.read_bytes() + b"tampered\n")
        self.assertEqual(spec.check(self.tmp), 1)

    def test_check_detects_a_stale_monolith_edit(self) -> None:
        spec.split(self.tmp)
        monolith = self.tmp / spec.SPEC_DIR / "design.md"
        monolith.write_bytes(monolith.read_bytes() + b"\nstale\n")
        self.assertEqual(spec.check(self.tmp), 1)

    def test_show_resolves_a_module(self) -> None:
        spec.split(self.tmp)
        out = self.run_show("meetings")
        self.assertIn("Requirement 5: Dual-Mode Meeting Capture", out)
        self.assertIn("Requirement 6: Structured Meeting Notes", out)
        self.assertIn("Components and Interfaces", out)

    def test_show_resolves_a_requirement_range(self) -> None:
        spec.split(self.tmp)
        out = self.run_show("R5-6")
        self.assertIn(":: R5 ::", out)
        self.assertIn(":: R6 ::", out)
        self.assertNotIn(":: R7 ::", out)

    def test_assemble_write_round_trips(self) -> None:
        spec.split(self.tmp)
        original = (self.tmp / spec.SPEC_DIR / "requirements.md").read_bytes()
        self.assertEqual(spec.assemble(self.tmp, write=True), 0)
        self.assertEqual((self.tmp / spec.SPEC_DIR / "requirements.md").read_bytes(), original)


if __name__ == "__main__":
    unittest.main()
