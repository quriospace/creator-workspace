#!/usr/bin/env bash
set -euo pipefail
# Deployed Preview replaces the standard site Worker with the MCP-enabled Preview Worker.
# Playwright MCP uses Zod v3 schemas; the converter expects that representation.
site_dir="$(node --input-type=module -e 'import {outputPaths} from "./scripts/build-output-paths.mjs"; process.stdout.write(outputPaths.site)')"
npm install --no-save --no-package-lock --no-audit --no-fund @cloudflare/playwright-mcp@0.0.6 @cloudflare/workers-oauth-provider@1.4.2 agents@0.0.109 zod@3.25.76 zod-to-json-schema@3.25.2
node scripts/check-preview-mcp-schema-deps.mjs
npx esbuild src/preview-worker.ts --bundle --format=esm --platform=browser --target=es2022 \
  --external:cloudflare:* --external:node:* --external:async_hooks --external:path --outfile="$site_dir/_worker.js"
test -s "$site_dir/_worker.js"
printf "_worker.js\n" > "$site_dir/.assetsignore"
