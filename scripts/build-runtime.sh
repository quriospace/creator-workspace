#!/usr/bin/env bash
set -euo pipefail
build_type="${1:-preview}"
if [ ! -d _build/projects ]; then echo "Missing compiled project artifacts." >&2; exit 1; fi
project_ids="$(node --input-type=module -e 'import {readdirSync} from "node:fs";process.stdout.write(readdirSync("_build/projects",{withFileTypes:true}).filter(e=>e.isDirectory()).map(e=>e.name).sort().join(","));')"
node scripts/generate-runtime-registry.mjs --projects-dir _build/projects --capabilities-dir _build/capabilities --project-ids "$project_ids" --build-type "$build_type"
preview_browser_mcp_enabled="${PREVIEW_BROWSER_MCP_ENABLED:-false}"
if [ "$build_type" = "preview" ] && [[ "$preview_browser_mcp_enabled" != "true" && "$preview_browser_mcp_enabled" != "false" ]]; then
  echo "PREVIEW_BROWSER_MCP_ENABLED must be true or false." >&2
  exit 2
fi
if [ "$build_type" = "preview" ] && [ "${PREVIEW_LOCAL:-0}" != "1" ] && [ "$preview_browser_mcp_enabled" = "true" ]; then
  npx esbuild src/preview-worker.ts --bundle --format=esm --platform=browser --target=es2022 \
    --external:cloudflare:* --external:node:* --external:async_hooks --external:path --outfile=_site/_worker.js
else
  npx esbuild src/worker.ts --bundle --format=esm --platform=browser --target=es2022 --outfile=_site/_worker.js
fi
test -s _site/_worker.js
printf "_worker.js\n" > _site/.assetsignore
