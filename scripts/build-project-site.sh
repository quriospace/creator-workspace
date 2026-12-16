#!/usr/bin/env bash
set -euo pipefail
build_type="${1:-}"
project_id="${2:-}"
if [[ "$build_type" != "preview" && "$build_type" != "production" ]] || [[ ! "$project_id" =~ ^[a-z0-9]+(-[a-z0-9]+)*$ ]]; then
  echo "Usage: scripts/build-project-site.sh <preview|production> <project-id>" >&2
  exit 2
fi
node scripts/validate-workspace.mjs
node --input-type=module <<'NODE'
import { mkdirSync, rmSync } from "node:fs";
import { outputRoot, outputPaths } from "./scripts/build-output-paths.mjs";
rmSync(outputRoot, { recursive: true, force: true });
for (const directory of [outputPaths.source, outputPaths.compiled, outputPaths.site, outputPaths.deployment]) {
  mkdirSync(directory, { recursive: true });
}
NODE
node scripts/prepare-project-sources.mjs "$build_type" "$project_id"
node scripts/build-capabilities.mjs
node scripts/build-project-app.mjs "$build_type" --site
bash scripts/build-site-worker.sh "$build_type" "$project_id"
node scripts/validate-preview-artifact.mjs
