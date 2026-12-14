#!/usr/bin/env bash
set -euo pipefail
build_type="${1:-}"
project_id="${2:-}"
if [[ "$build_type" != "preview" && "$build_type" != "production" ]] || [[ ! "$project_id" =~ ^[a-z0-9]+(-[a-z0-9]+)*$ ]]; then
  echo "Usage: scripts/build-site.sh <preview|production> <project-id>" >&2
  exit 2
fi
node scripts/validate-workspace.mjs
rm -rf _src _build _site
mkdir -p _site/portfolio
node scripts/prepare-project-sources.mjs "$build_type" "$project_id"
node scripts/build-capabilities.mjs
node scripts/build-project.mjs "$build_type"
bash scripts/build-runtime.sh "$build_type" "$project_id"
node scripts/validate-preview-artifact.mjs _site
