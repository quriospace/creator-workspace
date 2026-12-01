#!/usr/bin/env bash
set -euo pipefail

# Exercise the deployable Preview and Production build paths, then add every
# workspace project to this local-only test site so project E2E tests do not
# depend on whether a project is currently selected for public release.
bash scripts/build-preview.sh
bash scripts/build-worker-assets.sh
mkdir -p _site/projects

for project_dir in projects/*; do
  [ -d "$project_dir" ] || continue
  project_id="$(basename "$project_dir")"
  [ "$project_id" = "_template" ] && continue
  [ -f "$project_dir/project.json" ] || continue

  destination="$PWD/_site/projects/$project_id"
  rm -rf "$destination"
  mkdir -p "$destination"

  if [ -f "$project_dir/package.json" ] && [ -f "$project_dir/vite.config.ts" ]; then
    npm install --prefix "$project_dir" --no-package-lock --no-audit --no-fund
    VITE_SUPABASE_APP_ID="$project_id" npm run build --prefix "$project_dir" -- --outDir "$destination"
    cp "$project_dir/project.json" "$destination/project.json"
  else
    cp -R "$project_dir/." "$destination/"
  fi
done
