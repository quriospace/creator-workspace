#!/usr/bin/env bash
set -euo pipefail
project_id="${1:-}"
if [[ ! "$project_id" =~ ^[a-z0-9]+(-[a-z0-9]+)*$ ]]; then echo "Usage: scripts/build-preview.sh <project-id>" >&2; exit 2; fi
bash scripts/build-project-site.sh preview "$project_id"
if [ "${PREVIEW_LOCAL:-0}" != "1" ]; then
  bash scripts/build-preview-worker.sh
fi
