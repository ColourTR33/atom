"""Tests for slug rules, manifest editing, and end-to-end onboarding."""
from __future__ import annotations

import argparse
import random
import re
import shutil
import string
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

TOOLS = Path(__file__).resolve().parents[1]
REPO = TOOLS.parent
sys.path.insert(0, str(TOOLS))

from atomtools import guard, onboard, slug, yamlio  # noqa: E402

SLUG_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
RANDOM_ALPHABET = string.ascii_letters + string.digits + " ._-/\\:*?\"<>|éßЖ漢\t\n"


class SlugTest(unittest.TestCase):
    def test_examples_from_requirement_21(self) -> None:
        self.assertEqual(slug.sanitize("Example Client Ltd.", "client"), "Example-Client-Ltd")
        self.assertEqual(slug.sanitize("Project 1", "project"), "Project-1")
        self.assertEqual(slug.sanitize("a  /  b", "x"), "a-b")
        for bad in ("", "...", "--", "CON", "nul", "Com1", "LPT9", "漢字"):
            self.assertEqual(slug.sanitize(bad, "client"), "client", bad)

    def test_random_names_always_give_a_safe_slug(self) -> None:
        rng = random.Random(21)
        for _ in range(2000):
            name = "".join(rng.choice(RANDOM_ALPHABET) for _ in range(rng.randint(0, 90)))
            result = slug.sanitize(name, "client")
            self.assertRegex(result, SLUG_RE, repr(name))
            self.assertNotIn(result[0], "-_")
            self.assertNotIn(result[-1], "-_")
            self.assertNotIn(result.upper(), slug.WINDOWS_RESERVED)

    def test_collisions_are_deterministic_case_insensitive_and_bounded(self) -> None:
        self.assertEqual(slug.resolve_collision("Acme", []), "Acme")
        self.assertEqual(slug.resolve_collision("Acme", ["acme"]), "Acme-2")
        self.assertEqual(slug.resolve_collision("Acme", ["Acme", "Acme-2", "ACME-3"]), "Acme-4")
        long = "a" * 64
        resolved = slug.resolve_collision(long, [long])
        self.assertEqual(resolved, "a" * 62 + "-2")
        self.assertLessEqual(len(resolved), 64)


class YamlTest(unittest.TestCase):
    def setUp(self) -> None:
        self.template = (REPO / ".kiro/templates/ClientTemplate/SoW/Project 1/ProjectManifest.yaml"
                         ).read_text(encoding="utf-8")

    def test_projector_code_round_trips_as_a_quoted_string(self) -> None:
        for code in ("00008942", "00000000", "0", "00008035"):
            text = yamlio.set_values(self.template, {"projector_code": code})
            self.assertIn(f'projector_code: "{code}"', text)
            self.assertEqual(yamlio.get(text, "projector_code"), code)
            self.assertEqual(yamlio.unquoted_strings(text, ["projector_code"]), [])

    def test_unquoted_projector_code_is_detected(self) -> None:
        text = self.template.replace('projector_code: "<TO COMPLETE>"', "projector_code: 00008942")
        self.assertEqual(yamlio.unquoted_strings(text, ["projector_code"]), ["projector_code"])

    def test_comments_are_preserved_and_nested_keys_resolve(self) -> None:
        text = yamlio.set_values(self.template, {"delivery_team.tdm.name": "Jo Bloggs"})
        self.assertIn("# Keep quoted to preserve leading zeros", text)
        self.assertEqual(yamlio.get(text, "delivery_team.tdm.name"), "Jo Bloggs")
        self.assertEqual(yamlio.get(text, "delivery_team.dev_lead.name"), yamlio.PLACEHOLDER)

    def test_awkward_strings_round_trip(self) -> None:
        rng = random.Random(7)
        alphabet = string.printable + "éß漢"
        for _ in range(500):
            value = "".join(rng.choice(alphabet) for _ in range(rng.randint(0, 40)))
            text = yamlio.set_values(self.template, {"engagement_name": value})
            self.assertEqual(yamlio.get(text, "engagement_name"), value, repr(value))

    def test_lists_replace_block_items(self) -> None:
        text = self.template + "\n  - \"old\"\n"
        text = yamlio.set_values(text, {"calendar_keywords": ["Phoenix", "Go-live"]})
        self.assertIn('calendar_keywords: ["Phoenix", "Go-live"]', text)
        self.assertNotIn('"old"', text)

    def test_unknown_key_fails_loudly(self) -> None:
        with self.assertRaises(KeyError):
            yamlio.set_values(self.template, {"projector_cod": "1"})


def parse(*argv: str) -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(dest="command", required=True)
    onboard.register(commands)
    return parser.parse_args(list(argv))


class OnboardingTest(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = Path(tempfile.mkdtemp(prefix="atom-onboard-"))
        self.root = self.tmp / "repo"
        self.root.mkdir()
        subprocess.run(["git", "init", "-q", "-b", "main"], cwd=self.root, check=True)
        shutil.copytree(TOOLS / "git-hooks", self.root / "tools" / "git-hooks")
        shutil.copytree(REPO / ".kiro/templates", self.root / ".kiro/templates")
        shutil.copy(REPO / ".gitignore", self.root / ".gitignore")
        self.assertTrue(guard.install(self.root))
        patcher = mock.patch.object(guard, "disk_encryption", return_value=("on", "test"))
        patcher.start()
        self.addCleanup(patcher.stop)
        self.clients = self.root / ".kiro/.local/Clients"

    def tearDown(self) -> None:
        shutil.rmtree(self.tmp, ignore_errors=True)

    def run_command(self, *argv: str) -> int:
        return onboard.dispatch(self.root, parse(*argv))

    def test_onboard_creates_the_full_tree_with_verified_manifests(self) -> None:
        code = self.run_command("onboard", "--client", "Example Client Ltd.", "--project",
                                "Phoenix Migration", "--projector-code", "00008942",
                                "--email-domain", "example.com")
        self.assertEqual(code, 0)
        client = self.clients / "Example-Client-Ltd"
        for folder in ("Actions/Completed", "Architecture", "Expenses", "Notes", "Reports",
                       "Time", "Transcripts", "SoW/Phoenix-Migration"):
            self.assertTrue((client / folder).is_dir(), folder)
        self.assertEqual(list(client.rglob(".gitkeep")), [])
        project = (client / "SoW/Phoenix-Migration/ProjectManifest.yaml").read_text(encoding="utf-8")
        self.assertIn('projector_code: "00008942"', project)
        manifest = (client / "ClientManifest.yaml").read_text(encoding="utf-8")
        self.assertEqual(yamlio.get(manifest, "client_slug"), "Example-Client-Ltd")
        self.assertIn('email_domains: ["example.com"]', manifest)
        status = subprocess.run(["git", "status", "--porcelain", "--untracked-files=all"],
                                cwd=self.root, capture_output=True, text=True).stdout
        self.assertNotIn(".local", status)

    def test_second_onboard_of_the_same_name_never_overwrites(self) -> None:
        self.assertEqual(self.run_command("onboard", "--client", "Acme", "--project", "One"), 0)
        self.assertEqual(self.run_command("onboard", "--client", "acme", "--project", "Two"), 0)
        self.assertTrue((self.clients / "Acme/SoW/One").is_dir())
        self.assertTrue((self.clients / "acme-2/SoW/Two").is_dir())

    def test_add_project_resolves_collisions(self) -> None:
        self.run_command("onboard", "--client", "Acme", "--project", "Phoenix")
        self.assertEqual(self.run_command("add-project", "--client", "acme", "--project", "Phoenix",
                                          "--projector-code", "00008976"), 0)
        manifest = (self.clients / "Acme/SoW/Phoenix-2/ProjectManifest.yaml").read_text(encoding="utf-8")
        self.assertIn('projector_code: "00008976"', manifest)

    def test_failure_leaves_nothing_behind(self) -> None:
        with mock.patch.object(onboard, "_write_manifest", side_effect=onboard.OnboardError("boom")):
            self.assertEqual(self.run_command("onboard", "--client", "Acme", "--project", "X"), 1)
        self.assertEqual([p.name for p in self.clients.iterdir()], [])

    def test_guard_failure_blocks_writes(self) -> None:
        (self.root / ".gitignore").write_text("", encoding="utf-8")
        self.assertEqual(self.run_command("onboard", "--client", "Acme", "--project", "X"), 1)
        self.assertFalse(self.clients.exists() and any(self.clients.iterdir()))


if __name__ == "__main__":
    unittest.main()
