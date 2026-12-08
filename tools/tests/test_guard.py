"""Integration tests for the egress guard, run against throwaway git repos."""
from __future__ import annotations

import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

TOOLS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(TOOLS))

from atomtools import gitutil, guard  # noqa: E402

GIT_IDENTITY = ["-c", "user.name=Atom Test", "-c", "user.email=test@example.invalid",
                "-c", "commit.gpgsign=false"]


def git(repo: Path, *args: str, check: bool = True) -> subprocess.CompletedProcess:
    return subprocess.run(["git", *GIT_IDENTITY, *args], cwd=str(repo),
                          capture_output=True, text=True, check=check)


class GuardRepoTest(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = Path(tempfile.mkdtemp(prefix="atom-guard-"))
        self.repo = self.tmp / "repo"
        self.repo.mkdir()
        git(self.repo, "init", "-q", "-b", "main")
        shutil.copytree(TOOLS / "git-hooks", self.repo / "tools" / "git-hooks")
        shutil.copy(TOOLS.parent / ".gitignore", self.repo / ".gitignore")
        self.assertTrue(guard.install(self.repo))

    def tearDown(self) -> None:
        shutil.rmtree(self.tmp, ignore_errors=True)

    def write(self, rel: str, text: str = "x\n") -> None:
        path = self.repo / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")

    def test_gitignore_excludes_local_at_any_depth(self) -> None:
        self.assertTrue(gitutil.is_ignored(self.repo, ".kiro/.local/Clients/a.md"))
        self.assertTrue(gitutil.is_ignored(self.repo, "deep/er/.local/b.md"))
        self.assertFalse(gitutil.is_ignored(self.repo, "docs/local/c.md"))

    def test_pre_commit_allows_clean_commit(self) -> None:
        self.write("README.md")
        git(self.repo, "add", "README.md")
        self.assertEqual(git(self.repo, "commit", "-q", "-m", "clean", check=False).returncode, 0)

    def test_pre_commit_blocks_force_added_local_file(self) -> None:
        self.write(".kiro/.local/Clients/Acme/Transcripts/t.md", "secret\n")
        git(self.repo, "add", "-f", ".kiro/.local/Clients/Acme/Transcripts/t.md")
        self.assertEqual(gitutil.tracked_local_paths(self.repo),
                         [".kiro/.local/Clients/Acme/Transcripts/t.md"])
        result = git(self.repo, "commit", "-q", "-m", "leak", check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("atom-guard: commit blocked", result.stderr)

    def test_pre_push_blocks_commit_made_with_no_verify(self) -> None:
        remote = self.tmp / "remote.git"
        subprocess.run(["git", "init", "-q", "--bare", str(remote)], check=True)
        git(self.repo, "remote", "add", "origin", str(remote))
        self.write("README.md")
        git(self.repo, "add", "README.md")
        git(self.repo, "commit", "-q", "-m", "clean")
        self.assertEqual(git(self.repo, "push", "-q", "origin", "main", check=False).returncode, 0)

        self.write("notes/.local/leak.md", "secret\n")
        git(self.repo, "add", "-f", "notes/.local/leak.md")
        git(self.repo, "commit", "-q", "--no-verify", "-m", "leak")
        git(self.repo, "rm", "-q", "--cached", "notes/.local/leak.md")
        git(self.repo, "commit", "-q", "-m", "remove leak from tip")
        result = git(self.repo, "push", "origin", "main", check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("atom-guard: push blocked", result.stderr)

    def test_install_refuses_foreign_hook_unless_forced(self) -> None:
        target = gitutil.hooks_dir(self.repo) / "pre-commit"
        target.write_text("#!/bin/sh\necho mine\n", encoding="utf-8")
        self.assertFalse(guard.install(self.repo))
        self.assertIn("echo mine", target.read_text(encoding="utf-8"))
        self.assertTrue(guard.install(self.repo, force=True))
        self.assertTrue((target.parent / "pre-commit.pre-atom.bak").exists())
        self.assertEqual(target.read_bytes(), guard.hook_source(self.repo, "pre-commit"))


if __name__ == "__main__":
    unittest.main()
