#!/usr/bin/env bash
set -euo pipefail
# Keep Preview project composition locally, but use the standard app Worker because
# local Wrangler does not provide Cloudflare's remote Browser binding.
PREVIEW_LOCAL=1 bash scripts/build-preview.sh
