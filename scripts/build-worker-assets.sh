#!/usr/bin/env bash
set -euo pipefail
rm -rf _site _build
mkdir -p _site/creator
cp index.html _site/
cp -R assets content images shared portfolio _site/
node scripts/write-creator-profile.mjs production _site/creator/profile.json
node scripts/validate-workspace.mjs
node scripts/build-project.mjs production
bash scripts/build-runtime.sh
if find _site/projects -name server.js -print -quit | grep -q .; then
  echo "Project server modules must not be included in public static assets." >&2
  exit 1
fi
rm -rf _build
