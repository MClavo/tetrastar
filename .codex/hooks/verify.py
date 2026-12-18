
import hashlib
import json
import os
import stat
import subprocess
import sys
import tempfile
from pathlib import Path


def finish(message=None):
    result = {}
    if message:
        result["systemMessage"] = message

    print(json.dumps(result))


def retry(reason):
    print(json.dumps({
        "decision": "block",
        "reason": reason,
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


def main():
    event = json.load(sys.stdin)
    root = Path(__file__).resolve().parents[2]

    cache = None
    before = None
    session_id = event.get("session_id")
    if isinstance(session_id, str) and session_id:
        try:
            before = fingerprint(root)
            cache = cache_path(root, session_id)
            with cache.open("rb") as saved:
                if saved.read(len(before) + 1) == before:
                    finish()
                    return
        except FileNotFoundError:
            pass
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
    except (subprocess.TimeoutExpired, OSError) as exc:
        finish(f"Verification could not complete: {exc}")
        return

    if result.returncode == 0:
        if cache is not None:
            try:
                if fingerprint(root) == before:
                    save_fingerprint(cache, before)
            except (OSError, subprocess.SubprocessError):
                pass
        finish("Tetrastar verification passed.")
        return

    if event.get("stop_hook_active", False):
        finish(
            "Verification still fails after one correction attempt. "
            "Manual intervention is required."
        )
        return

    retry(
        "Tetrastar verification failed. Fix the following errors. "
        "Do not run verification manually; the Stop hook will "
        "verify the corrected implementation.\n\n"
        + result.stdout[-6000:]
    )


if __name__ == "__main__":
    main()
