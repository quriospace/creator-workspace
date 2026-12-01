#!/usr/bin/env bash
set -euo pipefail

# Exercise Preview with synthetic defaults and Production with synthetic
# creator-profile variables. This script only builds a local Playwright site;
# it never deploys or pushes tags.
export CREATOR_DISPLAY_NAME="Automated Test Creator"
export CREATOR_TAGLINE="A test tagline for the creator profile."
export CREATOR_BIO="A synthetic profile used only by automated tests."
export CREATOR_LOCATION="Test Location"

bash scripts/build-preview.sh

# Preview must ignore CREATOR_* values, even when they are present in the
# environment. Keep its generated profile synthetic.
node --input-type=module <<'NODE'
import { readFileSync } from "node:fs";
const profile = JSON.parse(readFileSync("_site/creator/profile.json", "utf8"));
const defaults = JSON.parse(readFileSync("creator/profile.defaults.json", "utf8"));
if (JSON.stringify(profile) !== JSON.stringify(defaults)) {
  throw new Error("Preview creator profile must match the canonical synthetic defaults.");
}
NODE

# A public release request is merged before its immutable tag is created.
# Give the local production-build test a temporary tag at this checkout so
# the real Worker asset builder can exercise the exact release selection.
temporary_release_tags=()
cleanup_temporary_tags() {
  for tag in "${temporary_release_tags[@]}"; do
    git tag -d "$tag" >/dev/null 2>&1 || true
  done
}
trap cleanup_temporary_tags EXIT

while IFS=$'\t' read -r project_id version; do
  [ -n "$project_id" ] || continue
  tag="project/$project_id/v$version"

  if git cat-file -e "$tag:projects/$project_id/index.html" 2>/dev/null; then
    continue
  fi

  if git show-ref --verify --quiet "refs/tags/$tag"; then
    echo "Existing immutable tag $tag does not contain the selected project files." >&2
    exit 1
  fi

  request_file="releases/requests/$project_id-v$version.json"
  [ -f "$request_file" ] || {
    echo "Missing release request for selected project $project_id v$version." >&2
    exit 1
  }

  request_project="$(jq -r '.project_id // empty' "$request_file")"
  request_version="$(jq -r '.version // empty' "$request_file")"
  request_publish="$(jq -r '.publish // false' "$request_file")"
  if [ "$request_project" != "$project_id" ] ||
     [ "$request_version" != "$version" ] ||
     [ "$request_publish" != "true" ]; then
    echo "A temporary test tag requires a matching publish:true request: $request_file" >&2
    exit 1
  fi

  git tag "$tag" HEAD
  temporary_release_tags+=("$tag")
done < <(jq -r '.projects[] | [.project_id, .version] | @tsv' portfolio/portfolio.json)

bash scripts/build-worker-assets.sh

# Production profile generation must consume the synthetic CREATOR_* values.
node --input-type=module <<'NODE'
import { readFileSync } from "node:fs";
const profile = JSON.parse(readFileSync("_site/creator/profile.json", "utf8"));
const expected = {
  display_name: "CurioSpace Test Creator",
  tagline: "A test tagline for the creator profile.",
  bio: "A synthetic profile used only by automated tests.",
  location: "Test Location"
};
for (const [key, value] of Object.entries(expected)) {
  if (profile[key] !== value) throw new Error("Production creator profile did not use " + key + ".");
}
NODE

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

cleanup_temporary_tags
trap - EXIT
