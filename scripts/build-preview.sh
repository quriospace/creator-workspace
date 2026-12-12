#!/usr/bin/env bash
set -euo pipefail
bash scripts/build-site.sh preview
if [ "${PREVIEW_LOCAL:-0}" != "1" ]; then
  bash scripts/build-preview-worker.sh
fi
