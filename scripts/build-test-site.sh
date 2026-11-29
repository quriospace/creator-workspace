#!/usr/bin/env bash
set -euo pipefail

# Build the normal portfolio shell, then merge the unreleased branch-preview
# projects into the local test site so both surfaces can be tested together.
bash scripts/build-preview.sh
bash scripts/build-worker-assets.sh
mkdir -p _site/projects
cp -R _preview/projects/. _site/projects/
