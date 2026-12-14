#!/usr/bin/env bash
set -euo pipefail
project_id="${1:-}"
if [[ ! "$project_id" =~ ^[a-z0-9]+(-[a-z0-9]+)*$ ]]; then echo "Usage: scripts/build-worker-assets.sh <project-id>" >&2; exit 2; fi
bash scripts/build-site.sh production "$project_id"
