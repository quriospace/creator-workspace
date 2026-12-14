#!/usr/bin/env bash
set -euo pipefail
build_type="${1:-preview}"
project_id="${2:-}"
if [[ ! "$project_id" =~ ^[a-z0-9]+(-[a-z0-9]+)*$ ]]; then echo "Usage: scripts/build-runtime.sh <preview|production> <project-id>" >&2; exit 2; fi
if [ ! -d _build/projects ]; then echo "Missing compiled project artifacts." >&2; exit 1; fi
built_project_id="$(node --input-type=module -e 'import {readdirSync} from "node:fs"; const ids=readdirSync("_build/projects",{withFileTypes:true}).filter(e=>e.isDirectory()).map(e=>e.name).sort(); if(ids.length!==1) throw new Error("Runtime build requires exactly one project artifact."); process.stdout.write(ids[0]);')"
if [ "$built_project_id" != "$project_id" ]; then echo "Runtime build project does not match the selected project." >&2; exit 1; fi
node scripts/generate-runtime-registry.mjs --projects-dir _build/projects --capabilities-dir _build/capabilities --project-ids "$project_id" --build-type "$build_type"
npx esbuild src/project-site-worker.ts --bundle --format=esm --platform=browser --target=es2022 --outfile=_site/_worker.js
test -s _site/_worker.js
printf "_worker.js\n" > _site/.assetsignore
