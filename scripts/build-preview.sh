#!/usr/bin/env bash
set -euo pipefail
node scripts/validate-workspace.mjs
rm -rf _preview _build _site
mkdir -p _preview/shared _preview/assets _preview/portfolio _preview/creator
cp -R shared/. _preview/shared/
cp -R assets/. _preview/assets/
cp index.html _preview/index.html
node scripts/write-creator-profile.mjs preview _preview/creator/profile.json
node scripts/build-project.mjs preview
for directory in content images; do
  if [ -d "$directory" ]; then cp -R "$directory" _preview/; fi
done
node --input-type=module <<'NODE'
import { readFileSync, writeFileSync } from "node:fs";
const registry = JSON.parse(readFileSync("projects/index.json", "utf8"));
const projects = registry.projects.map(item => {
  const manifest = JSON.parse(readFileSync("projects/" + item.id + "/project.json", "utf8"));
  return { project_id: item.id, version: manifest.current_version, tag: "project/" + item.id + "/v" + manifest.current_version, title: manifest.title, summary: manifest.summary, category: manifest.category, featured: false };
});
writeFileSync("_preview/portfolio/portfolio.json", JSON.stringify({ schema_version: 1, projects }, null, 2) + "\n");
NODE
rm -rf _site
cp -R _preview _site
bash scripts/build-runtime.sh
node scripts/validate-preview-artifact.mjs _site
