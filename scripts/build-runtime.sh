#!/usr/bin/env bash
set -euo pipefail
if [ ! -d _build/projects ]; then
  echo "Missing compiled project artifacts. Run scripts/build-project.mjs first." >&2
  exit 1
fi
project_ids="$(node --input-type=module -e 'import { readdirSync } from "node:fs"; process.stdout.write(readdirSync("_build/projects", { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name).sort().join(","));')"
node scripts/generate-runtime-registry.mjs --projects-dir _build/projects --project-ids "$project_ids"
npx esbuild src/worker.ts --bundle --format=esm --platform=browser --target=es2022 --outfile=_site/_worker.js
test -s _site/_worker.js
