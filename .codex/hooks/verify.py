
import hashlib
import json
import os
import stat
import subprocess
import sys
import tempfile
from pathlib import Path


def finish(status, message):
    print(json.dumps({"systemMessage": f"[tetrastar:{status}] {message}"}))


def retry(reason):
    print(json.dumps({
        "decision": "block",
        "reason": f"[tetrastar:failed] {reason}",
    }))


def git_output(root, *args):
    return subprocess.check_output(
        ["git", *args],
        cwd=root,
        stderr=subprocess.DEVNULL,
        timeout=5,
    )


def fingerprint(root):
    # Formatting and linting run from the root, so include the entire worktree.
    paths = set(git_output(
        root, "ls-files", "-z", "--cached", "--others", "--exclude-standard",
    ).split(b"\0"))
    paths.discard(b"")
    # Vite can load these root files even when Git ignores them.
    paths.update(
        b".env" + suffix for suffix in (
            b"", b".local", b".development", b".development.local",
            b".production", b".production.local", b".test", b".test.local",
        )
    )

    digest = hashlib.sha256()
    for name in sorted(paths):
        path = root / os.fsdecode(name)
        try:
            mode = path.lstat().st_mode
        except FileNotFoundError:
            continue
        if not stat.S_ISREG(mode):
            # A link or submodule can bring in inputs outside the file list.
            raise OSError(f"Cannot fingerprint {path}")
        file_digest = hashlib.sha256()
        with path.open("rb") as source:
            for chunk in iter(lambda: source.read(1024 * 1024), b""):
                file_digest.update(chunk)
        digest.update(name + b"\0" + mode.to_bytes(4, "big") + file_digest.digest())
    return digest.hexdigest().encode("ascii")


def cache_path(root, session_id):
    git_dir = git_output(root, "rev-parse", "--absolute-git-dir")[:-1]
    session_key = hashlib.sha256(session_id.encode()).hexdigest()
    return Path(os.fsdecode(git_dir)) / "tetrastar-verify" / session_key


def save_fingerprint(cache, digest):
    cache.parent.mkdir(mode=0o700, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=cache.parent) as directory:
        temporary = Path(directory) / "fingerprint"
        temporary.write_bytes(digest)
        temporary.replace(cache)


def matching_digest(path, digest):
    try:
        with path.open("rb") as saved:
            return saved.read(len(digest) + 1) == digest
    except OSError:
        return False


def record_start(root, event):
    session_id = event.get("session_id")
    if not isinstance(session_id, str) or not session_id:
        return
    try:
        cache = cache_path(root, session_id)
        initial = cache.with_name(cache.name + ".initial")
        # Never replace an established session anchor. Dirty starts are not
        # eligible for the no-change shortcut.
        if initial.exists() or git_output(
            root, "status", "--porcelain=v1", "-z", "--untracked-files=all",
        ):
            return
        save_fingerprint(initial, fingerprint(root))
    except (OSError, UnicodeError, subprocess.SubprocessError):
        # A missing anchor means normal verification, not a skipped gate.
        pass


def main(session_start=False):
    root = Path(__file__).resolve().parents[2]
    try:
        event = json.load(sys.stdin)
        if not isinstance(event, dict):
            raise ValueError("Expected a JSON object")
    except (ValueError, UnicodeError) as exc:
        if session_start:
            print("{}")
        else:
            finish("infrastructure_error", f"Verification input is invalid: {exc}")
        return

    if session_start:
        record_start(root, event)
        print("{}")
        return

    cache = None
    before = None
    session_id = event.get("session_id")
    if isinstance(session_id, str) and session_id:
        try:
            before = fingerprint(root)
            cache = cache_path(root, session_id)
            if matching_digest(cache, before):
                finish("cached", "Reusing successful verification for unchanged inputs.")
                return
            initial = cache.with_name(cache.name + ".initial")
            if matching_digest(initial, before):
                finish("skipped", "No changes since the clean session start; verification not run.")
                return
        except (OSError, UnicodeError, subprocess.SubprocessError):
            cache = None

    try:
        result = subprocess.run(
            ["npm", "run", "verify"],
            cwd=root,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            timeout=540,
        )
    except subprocess.TimeoutExpired as exc:
        finish("timeout", f"Verification could not complete: {exc}")
        return
    except (OSError, UnicodeError) as exc:
        finish("infrastructure_error", f"Verification could not complete: {exc}")
        return

    if result.returncode == 0:
        if before is not None:
            try:
                if fingerprint(root) != before:
                    finish("infrastructure_error", "Inputs changed during verification; result not confirmed.")
                    return
            except (OSError, UnicodeError, subprocess.SubprocessError) as exc:
                finish("infrastructure_error", f"Could not confirm verification inputs: {exc}")
                return
        if cache is not None and before is not None:
            try:
                save_fingerprint(cache, before)
            except (OSError, UnicodeError, subprocess.SubprocessError):
                pass
        finish("passed", "Tetrastar verification passed.")
        return

    if event.get("stop_hook_active", False):
        finish(
            "failed",
            "Verification still fails after one correction attempt. "
            "Manual intervention is required.",
        )
        return

    retry(
        "Tetrastar verification failed. Fix the following errors. "
        "Do not run verification manually; the Stop hook will "
        "verify the corrected implementation.\n\n"
        + result.stdout[-6000:]
    )


if __name__ == "__main__":
    main(session_start=sys.argv[1:] == ["--session-start"])
