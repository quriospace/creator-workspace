#!/usr/bin/env bash
set -euo pipefail

node scripts/validate-workspace.mjs
rm -rf _preview
mkdir -p _preview/projects _preview/shared
cp -R shared/. _preview/shared/

for project_dir in projects/*; do
  [ -d "$project_dir" ] || continue
  project_id="$(basename "$project_dir")"
  [ "$project_id" = "_template" ] && continue
  mkdir -p "_preview/projects/$project_id"
  cp -R "$project_dir/." "_preview/projects/$project_id/"

  if [ -f "$project_dir/package.json" ] && [ -f "$project_dir/vite.config.ts" ]; then
    preview_project="$PWD/_preview/projects/$project_id"
    npm install --prefix "$preview_project" --no-package-lock --no-audit --no-fund
    build_dir="$PWD/_preview/.build/$project_id"
    VITE_SUPABASE_APP_ID="$project_id" npm run build --prefix "$preview_project" -- --outDir "$build_dir"
    cp "$project_dir/project.json" "$build_dir/project.json"
    rm -rf "$preview_project"
    mkdir -p "$preview_project"
    cp -R "$build_dir/." "$preview_project/"
  fi
done

rm -rf _preview/.build

# Use the portfolio shell but never copy creator-owned portfolio data into a public Preview.
mkdir -p _preview/assets _preview/portfolio
cp index.html _preview/index.html
cp -R assets/. _preview/assets/
cat > _preview/portfolio/portfolio.json <<'JSON'
{
  "schema_version": 1,
  "projects": [{
    "project_id": "sample-project",
    "version": "0.1.0",
    "tag": "preview-fixture",
    "title": "A sample project",
    "summary": "Synthetic preview content used to check the portfolio layout.",
    "category": "Example",
    "featured": true
  }]
}
JSON
if [ ! -d "_preview/projects/sample-project" ]; then
  mkdir -p _preview/projects/sample-project
  printf '%s\n' '<!doctype html><html lang="en"><meta charset="utf-8"><title>Preview sample</title><body><h1>Preview sample project</h1><p>Synthetic Preview-only content.</p><a href="/">Back to portfolio</a></body></html>' > _preview/projects/sample-project/index.html
fi
rm -rf _site
cp -R _preview _site
