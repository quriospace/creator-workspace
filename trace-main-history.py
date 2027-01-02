
#!/usr/bin/env python3

import re
import subprocess
from datetime import datetime, timezone
from pathlib import Path

ANCHORS = {
    "PR90_MERGE": "14bdc22d8bf2bbaea7f7c8ee432c5c3dbfcd2c55",
    "PR94_MERGE": "4ae125cf1248e7632516299837dd6cb40596af9d",
    "LOCAL_PR90": "5a1162467660346c852a093fa8417662a33d2296",
    "REPLAYED_PR90": "6d88c86055d85151a235cbaa4afd252d24d1315c",
    "PR95_BASE": "fca3753ec7a55489ad22b6faf0f144f4879014bb",
}

PATTERN = re.compile(
    r"^([0-9a-f]{40}) ([0-9a-f]{40}) "
    r"(.*) ([0-9]+) ([+-][0-9]{4})\t(.*)$"
)

def git(*args):
    return subprocess.run(
        ["git", *args],
        capture_output=True,
        text=True,
        check=False,
    )

def resolve(path):
    result = git("rev-parse", "--git-path", path)
    return Path(result.stdout.strip()).resolve()

def exists(sha):
    return git("cat-file", "-e", f"{sha}^{{commit}}").returncode == 0

def ancestor(a, b):
    return git("merge-base", "--is-ancestor", a, b).returncode == 0

def describe(sha):
    result = git("show", "-s", "--format=%h %s", sha)
    return result.stdout.strip() or sha[:12]

def main():
    refs_dir = resolve("logs")
    head_log = resolve("logs/HEAD")

    files = set()
    if refs_dir.exists():
        files.update(p for p in refs_dir.rglob("*") if p.is_file())
    if head_log.exists():
        files.add(head_log)

    entries = []

    for path in files:
        ref = str(path)
        try:
            lines = path.read_text(errors="replace").splitlines()
        except OSError:
            continue

        for line in lines:
            match = PATTERN.match(line)
            if not match:
                continue

            old, new, identity, timestamp, tz, message = match.groups()
            dt = datetime.fromtimestamp(
                int(timestamp), timezone.utc
            )

            entries.append({
                "ref": ref,
                "old": old,
                "new": new,
                "time": dt,
                "identity": identity,
                "message": message,
            })

    entries.sort(key=lambda e: e["time"])

    print(f"Reflog directory: {refs_dir}")
    print(f"Reflog files found: {len(files)}")
    print(f"Valid reflog entries: {len(entries)}")

    anchors = {
        name: sha for name, sha in ANCHORS.items() if exists(sha)
    }

    print("\n=== ALL REF MOVEMENTS ===")
    for e in entries:
        print(
            f'{e["time"].isoformat()} | {e["ref"]}\n'
            f'  {e["old"][:12]} -> {e["new"][:12]}\n'
            f'  {e["message"]}'
        )

    print("\n=== MAIN MOVEMENTS ===")
    for e in entries:
        if "/refs/heads/main" in e["ref"] or \
           "/refs/remotes/origin/main" in e["ref"]:
            print(
                f'{e["time"].isoformat()} '
                f'{e["old"][:12]} -> {e["new"][:12]} '
                f'{e["message"]}'
            )

    print("\n=== PR #90 HISTORY TRANSITIONS ===")
    for e in entries:
        if not exists(e["old"]) or not exists(e["new"]):
            continue

        for name in ("PR90_MERGE", "LOCAL_PR90"):
            anchor_sha = anchors.get(name)
            if not anchor_sha:
                continue

            before = ancestor(anchor_sha, e["old"])
            after = ancestor(anchor_sha, e["new"])

            if before != after:
                print(
                    f'\n{name} changed ancestry on {e["ref"]}'
                    f'\n  Time: {e["time"].isoformat()}'
                    f'\n  Old: {describe(e["old"])}'
                    f'\n  New: {describe(e["new"])}'
                    f'\n  Action: {e["message"]}'
                )

    print("\n=== MAIN REF RESET / REBASE / UPDATE EVENTS ===")
    for e in entries:
        if "refs/heads/main" not in e["ref"] and \
           "refs/remotes/origin/main" not in e["ref"]:
            continue

        print(
            f'{e["time"].isoformat()} | '
            f'{e["old"][:12]} -> {e["new"][:12]} | '
            f'{e["message"]}'
        )

    print("\n=== ANCHOR PARENT RELATIONSHIPS ===")
    for name, sha in anchors.items():
        result = git("show", "-s", "--format=%H%n%P%n%s", sha)
        print(f"\n{name}\n{result.stdout.strip()}")

if __name__ == "__main__":
    main()
