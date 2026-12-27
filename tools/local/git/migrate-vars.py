#!/usr/bin/env python3
"""Transfer .env values to GitHub CLI without shell interpolation or newline loss."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path


def read_env_value(path: str, requested_name: str) -> str:
    """Read dotenv-style values, including physically multiline quoted values."""
    text = Path(path).read_text(encoding="utf-8-sig")
    lines = text.splitlines(keepends=True)
    index = 0

    while index < len(lines):
        raw = lines[index]
        line = raw.rstrip("\r\n")
        newline = raw[len(line):]
        stripped = line.lstrip()
        if not stripped or stripped.startswith("#"):
            index += 1
            continue
        if stripped.startswith("export "):
            stripped = stripped[7:].lstrip()
        if "=" not in stripped:
            index += 1
            continue

        name, value = stripped.split("=", 1)
        if name.strip() != requested_name:
            index += 1
            continue

        if value.startswith(("'", '"')):
            quote = value[0]
            content = value[1:] + newline
            while True:
                closing = None
                escaped = False
                for position, char in enumerate(content):
                    if quote == '"' and char == "\\" and not escaped:
                        escaped = True
                        continue
                    if char == quote and not escaped:
                        closing = position
                        break
                    escaped = False
                if closing is not None:
                    result = content[:closing]
                    if quote == '"':
                        result = (
                            result.replace("\\n", "\n")
                            .replace("\\r", "\r")
                            .replace("\\t", "\t")
                            .replace('\\"', '"')
                            .replace("\\\\", "\\")
                        )
                    return result
                index += 1
                if index >= len(lines):
                    raise ValueError(f"Unterminated quoted value for {requested_name}")
                content += lines[index]
        else:
            # dotenv unquoted values end at a whitespace-prefixed comment.
            value = value.rstrip("\r\n")
            marker = value.find(" #")
            if marker >= 0:
                value = value[:marker]
            return value.rstrip()

        index += 1

    raise KeyError(requested_name)


def main() -> int:
    if len(sys.argv) < 4 or sys.argv[3] != "--":
        print("Usage: migrate-vars.py ENV_FILE NAME -- COMMAND [ARGS...]", file=sys.stderr)
        return 2
    env_file, name = sys.argv[1], sys.argv[2]
    command = sys.argv[4:]
    try:
        value = read_env_value(env_file, name)
    except (KeyError, ValueError) as error:
        print(str(error), file=sys.stderr)
        return 1

    # subprocess input is bytes, not command substitution or shell variables.
    # This preserves embedded and trailing newlines exactly.
    result = subprocess.run(command, input=value.encode("utf-8"), check=False)
    return result.returncode


if __name__ == "__main__":
    raise SystemExit(main())
