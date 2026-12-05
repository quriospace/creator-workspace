#!/usr/bin/env bash
set -euo pipefail

export CREATOR_DISPLAY_NAME="Automated Test Creator"
export CREATOR_TAGLINE="A test tagline for the creator profile."
export CREATOR_BIO="A synthetic profile used only by automated tests."
export CREATOR_LOCATION="Test Location"

# Build Preview first; this is the local Worker/Playwright test target because
# it contains every registered project and its compiled server modules.
bash scripts/build-preview.sh
node --input-type=module <<'NODE'
import { readFileSync } from "node:fs";
const profile = JSON.parse(readFileSync("_site/creator/profile.json", "utf8"));
const defaults = JSON.parse(readFileSync("creator/profile.defaults.json", "utf8"));
if (JSON.stringify(profile) !== JSON.stringify(defaults)) {
  throw new Error("Preview profile must match canonical synthetic defaults.");
}
NODE
mv _site _preview-site

temporary_release_tags=()
cleanup_temporary_tags() {
  for tag in "${temporary_release_tags[@]}"; do
    git tag -d "$tag" >/dev/null 2>&1 || true
  done
}
trap cleanup_temporary_tags EXIT

# Create temporary tags only for local test fixtures whose matching release
# request explicitly asks for publication. Never move an existing tag.
while IFS=$'\t' read -r project_id version; do
  [ -n "$project_id" ] || continue
  tag="project/$project_id/v$version"
  if git cat-file -e "$tag:projects/$project_id/index.html" 2>/dev/null; then
    continue
  fi
  if git show-ref --verify --quiet "refs/tags/$tag"; then
    echo "Existing immutable project tag is missing its selected files: $tag" >&2
    exit 1
  fi
  request_file="releases/requests/$project_id-v$version.json"
  [ -f "$request_file" ] || { echo "Missing release request $request_file" >&2; exit 1; }
  [ "$(jq -r '.project_id // empty' "$request_file")" = "$project_id" ] || exit 1
  [ "$(jq -r '.version // empty' "$request_file")" = "$version" ] || exit 1
  [ "$(jq -r '.publish // false' "$request_file")" = "true" ] || exit 1
  git tag "$tag" HEAD
  temporary_release_tags+=("$tag")
done < <(jq -r '.projects[] | [.project_id, .version] | @tsv' portfolio/portfolio.json)

# Exercise the Production release path separately, then restore the Preview
# artifact so Playwright tests the full project/capability composition.
bash scripts/build-worker-assets.sh
test -s _site/_worker.js
node --input-type=module <<'NODE'
import { readFileSync, readdirSync, existsSync } from "node:fs";
const profile = JSON.parse(readFileSync("_site/creator/profile.json", "utf8"));
const expected = {
  display_name: "Automated Test Creator",
  tagline: "A test tagline for the creator profile.",
  bio: "A synthetic profile used only by automated tests.",
  location: "Test Location"
};
for (const [key, value] of Object.entries(expected)) {
  if (profile[key] !== value) throw new Error("Production profile did not use " + key + ".");
}
for (const project of readdirSync("_site/projects")) {
  if (existsSync("_site/projects/" + project + "/server.js")) {
    throw new Error("Project server module leaked into public assets: " + project);
  }
}
NODE

rm -rf _site
mv _preview-site _site
# Use a synthetic configured profile for the existing portfolio UI assertions.
node scripts/write-creator-profile.mjs production _site/creator/profile.json
cleanup_temporary_tags
trap - EXIT
