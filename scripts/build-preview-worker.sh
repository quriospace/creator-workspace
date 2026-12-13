#!/usr/bin/env bash
set -euo pipefail
# This script is invoked only by the deployed Preview build. Production and
# local Playwright builds continue to use the shared standard Worker.
# Playwright MCP uses Zod v3 schemas; the converter expects that representation.
npm install --no-save --no-package-lock --no-audit --no-fund @cloudflare/playwright-mcp@0.0.6 @cloudflare/workers-oauth-provider@1.4.2 agents@0.0.109 zod@3.25.76 zod-to-json-schema@3.25.2
node scripts/check-preview-mcp-schema-deps.mjs
npx esbuild src/preview-worker.ts --bundle --format=esm --platform=browser --target=es2022 \
  --external:cloudflare:* --external:node:* --external:async_hooks --external:path --outfile=_site/_worker.js
test -s _site/_worker.js
printf "_worker.js\n" > _site/.assetsignore
