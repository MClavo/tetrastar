
import json
import subprocess
import sys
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


def main():
    event = json.load(sys.stdin)

    root = Path(__file__).resolve().parents[2]

    changed = subprocess.check_output(
        [
            "git", "status", "--porcelain",
            "--untracked-files=all", "--",
            "frontend/",
            "backend/",
            "packages/",
            "e2e/",
            "package.json",
            "package-lock.json",
            "*.config.*",
            "tsconfig*.json",
            ".dependency-cruiser.js",
        ],
        cwd=root,
        text=True,
    )

    if not changed.strip():
        finish()
        return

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
