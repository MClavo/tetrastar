import io
import json
import os
import subprocess
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import Mock, patch

import verify


class VerifyHookTest(unittest.TestCase):
    def setUp(self):
        self.directory = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.root = self.directory / "repo"
        self.root.mkdir()
        self.git("init", "--quiet")
        (self.root / ".gitignore").write_text("*.log\n.env\n")
        self.tracked = self.root / "docs" / "guide.md"
        self.tracked.parent.mkdir()
        self.tracked.write_text("original\n")
        self.git("add", ".")
        self.git(
            "-c", "user.name=Hook Test", "-c", "user.email=test@example.com",
            "-c", "commit.gpgsign=false", "commit", "--quiet", "-m", "Fixture",
        )

        self.npm = Mock(return_value=subprocess.CompletedProcess([], 0, stdout=""))
        run = subprocess.run

        def fake_npm(args, **kwargs):
            if args[0] == "npm":
                self.assertEqual(args, ["npm", "run", "verify"])
                self.assertEqual(kwargs["timeout"], 540)
                return self.npm(args, **kwargs)
            return run(args, **kwargs)

        self.enterContext(patch.object(verify.subprocess, "run", side_effect=fake_npm))

    def git(self, *args):
        subprocess.run(["git", *args], cwd=self.root, check=True, capture_output=True)

    def stop(self, root=None, session_start=False, **event):
        hook = (root or self.root) / ".codex" / "hooks" / "verify.py"
        output = io.StringIO()
        payload = io.StringIO(json.dumps({"session_id": "session", **event}))
        with patch.object(verify, "__file__", str(hook)), patch("sys.stdin", payload):
            with redirect_stdout(output):
                verify.main(session_start=session_start)
        return json.loads(output.getvalue())

    def test_unchanged_content_reuses_success_only_in_same_session_and_worktree(self):
        self.assertIn("passed", self.stop()["systemMessage"])
        (self.root / "build.log").write_text("ignored output\n")
        self.assertIn("[tetrastar:cached]", self.stop()["systemMessage"])
        self.npm.assert_called_once()

        self.assertIn("passed", self.stop(session_id="another")["systemMessage"])
        worktree = self.directory / "worktree"
        self.git("worktree", "add", "--quiet", "--detach", str(worktree))
        self.assertIn("passed", self.stop(root=worktree)["systemMessage"])
        self.assertIn("[tetrastar:cached]", self.stop(root=worktree)["systemMessage"])
        self.assertEqual(self.npm.call_count, 3)

    def test_repeated_edits_to_the_same_document_invalidate_success(self):
        timestamp = self.tracked.stat()
        self.stop()
        for content in ("revision\n", "rewrites\n"):
            self.tracked.write_text(content)
            os.utime(self.tracked, ns=(timestamp.st_atime_ns, timestamp.st_mtime_ns))
            self.assertIn("passed", self.stop()["systemMessage"])
            self.assertIn("[tetrastar:cached]", self.stop()["systemMessage"])
        self.assertEqual(self.npm.call_count, 3)

    def test_new_and_deleted_files_invalidate_success(self):
        self.stop()
        config = self.root / "new\nconfig.json"
        config.write_text("{}\n")
        self.assertIn("passed", self.stop()["systemMessage"])
        config.unlink()
        self.assertIn("passed", self.stop()["systemMessage"])
        self.tracked.unlink()
        self.assertIn("passed", self.stop()["systemMessage"])
        self.assertIn("[tetrastar:cached]", self.stop()["systemMessage"])
        self.assertEqual(self.npm.call_count, 4)

    def test_ignored_vite_environment_file_invalidates_success(self):
        self.stop()
        (self.root / ".env").write_text("PORT=3001\n")
        self.assertIn("passed", self.stop()["systemMessage"])
        self.assertIn("[tetrastar:cached]", self.stop()["systemMessage"])
        self.assertEqual(self.npm.call_count, 2)

    def test_failures_are_reported_and_allow_one_correction_attempt(self):
        self.npm.return_value = subprocess.CompletedProcess([], 1, stdout="gate failed")
        result = self.stop()
        self.assertEqual(result["decision"], "block")
        self.assertIn("[tetrastar:failed]", result["reason"])
        self.assertIn("gate failed", result["reason"])
        result = self.stop(stop_hook_active=True)
        self.assertIn("Manual intervention", result["systemMessage"])
        self.assertIn("[tetrastar:failed]", result["systemMessage"])
        self.npm.return_value = subprocess.CompletedProcess([], 0, stdout="")
        self.assertIn("passed", self.stop()["systemMessage"])
        self.assertIn("[tetrastar:cached]", self.stop()["systemMessage"])
        self.assertEqual(self.npm.call_count, 3)

    def test_timeout_does_not_cache_success(self):
        self.npm.side_effect = subprocess.TimeoutExpired("npm", 540)
        self.assertIn("[tetrastar:timeout]", self.stop()["systemMessage"])
        self.npm.side_effect = None
        self.assertIn("passed", self.stop()["systemMessage"])
        self.assertEqual(self.npm.call_count, 2)

    def test_success_is_discarded_when_content_changes_during_verification(self):
        def edit_during_verification(*args, **kwargs):
            self.tracked.write_text("edited during verification\n")
            return self.npm.return_value

        self.npm.side_effect = edit_during_verification
        self.assertIn("[tetrastar:infrastructure_error]", self.stop()["systemMessage"])
        self.npm.side_effect = None
        self.assertIn("passed", self.stop()["systemMessage"])
        self.assertIn("[tetrastar:cached]", self.stop()["systemMessage"])
        self.assertEqual(self.npm.call_count, 2)

    def test_invalid_cache_entry_is_replaced_after_success(self):
        self.stop()
        verify.cache_path(self.root, "session").write_text("incomplete cache entry")
        self.assertIn("passed", self.stop()["systemMessage"])
        self.assertIn("[tetrastar:cached]", self.stop()["systemMessage"])
        self.assertEqual(self.npm.call_count, 2)

    def test_fingerprinting_and_cache_errors_fall_back_to_verification(self):
        self.stop()
        with patch.object(verify, "fingerprint", side_effect=OSError):
            self.assertIn("passed", self.stop()["systemMessage"])
        with patch.object(verify, "cache_path", side_effect=OSError):
            self.assertIn("passed", self.stop()["systemMessage"])
        self.tracked.write_text("changed\n")
        with patch.object(verify, "save_fingerprint", side_effect=OSError):
            self.assertIn("passed", self.stop()["systemMessage"])
        self.assertIn("passed", self.stop()["systemMessage"])
        self.assertEqual(self.npm.call_count, 5)

    def test_clean_session_start_skips_only_unchanged_inputs(self):
        self.assertEqual(self.stop(session_start=True), {})
        self.assertIn("[tetrastar:skipped]", self.stop()["systemMessage"])
        self.npm.assert_not_called()
        self.tracked.write_text("changed\n")
        self.assertIn("[tetrastar:passed]", self.stop()["systemMessage"])
        self.assertIn("[tetrastar:cached]", self.stop()["systemMessage"])
        self.npm.assert_called_once()

    def test_dirty_session_start_never_skips(self):
        self.tracked.write_text("dirty\n")
        self.stop(session_start=True)
        self.assertIn("[tetrastar:passed]", self.stop()["systemMessage"])
        self.npm.assert_called_once()

    def test_session_anchor_is_not_replaced_by_later_start(self):
        self.stop(session_start=True)
        self.tracked.write_text("changed\n")
        self.git("add", ".")
        self.git("-c", "user.name=Hook Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false", "commit", "-m", "Change")
        self.stop(session_start=True)
        self.assertIn("[tetrastar:passed]", self.stop()["systemMessage"])
        self.npm.assert_called_once()

    def test_session_anchor_is_not_reused_for_another_session_or_worktree(self):
        self.stop(session_start=True)
        self.assertIn("[tetrastar:passed]", self.stop(session_id="another")["systemMessage"])
        worktree = self.directory / "worktree"
        self.git("worktree", "add", "--quiet", "--detach", str(worktree))
        self.assertIn("[tetrastar:passed]", self.stop(root=worktree)["systemMessage"])
        self.assertEqual(self.npm.call_count, 2)

    def test_missing_session_and_start_failure_do_not_skip(self):
        self.stop(session_start=True, session_id=None)
        self.assertIn("[tetrastar:passed]", self.stop(session_id=None)["systemMessage"])
        with patch.object(verify, "fingerprint", side_effect=OSError):
            self.stop(session_start=True)
        self.assertIn("[tetrastar:passed]", self.stop()["systemMessage"])
        self.assertEqual(self.npm.call_count, 2)

    def test_infrastructure_error_is_not_cached(self):
        self.npm.side_effect = OSError("npm unavailable")
        self.assertIn("[tetrastar:infrastructure_error]", self.stop()["systemMessage"])
        self.npm.side_effect = None
        self.assertIn("[tetrastar:passed]", self.stop()["systemMessage"])
        self.assertEqual(self.npm.call_count, 2)

    def test_new_environment_input_invalidates_start_anchor(self):
        self.stop(session_start=True)
        (self.root / ".env").write_text("PORT=3001\n")
        self.assertIn("[tetrastar:passed]", self.stop()["systemMessage"])
        self.npm.assert_called_once()
