#!/usr/bin/env bash
set -euo pipefail
# Keep Preview project composition locally, but use the standard app Worker because
# local Wrangler does not provide Cloudflare's remote Browser binding.
project_id="${1:-}"
if [[ ! "$project_id" =~ ^[a-z0-9]+(-[a-z0-9]+)*$ ]]; then echo "Usage: scripts/build-test-site.sh <project-id>" >&2; exit 2; fi
PREVIEW_LOCAL=1 bash scripts/build-preview.sh "$project_id"
