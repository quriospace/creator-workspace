#!/usr/bin/env bash
set -euo pipefail
before="${GITHUB_EVENT_BEFORE:?GITHUB_EVENT_BEFORE is required}"
after="${GITHUB_SHA:?GITHUB_SHA is required}"
changes=()
if [[ "$before" =~ ^0+$ ]]; then
  while IFS= read -r change; do
    changes+=("$change")
  done < <(git diff-tree --root --no-commit-id --name-status -r "$after" -- releases/requests)
else
  while IFS= read -r change; do
    changes+=("$change")
  done < <(git diff --name-status "$before" "$after" -- releases/requests)
fi
requests=()
for change in "${changes[@]}"; do
  status="${change%%$'\t'*}"
  changed_paths="${change#*$'\t'}"
  if [[ "$status" == R* || "$status" == C* ]]; then
    old_path="${changed_paths%%$'\t'*}"
    new_path="${changed_paths#*$'\t'}"
    if [[ "$old_path" =~ ^releases/requests/[^/]+\.json$ || "$new_path" =~ ^releases/requests/[^/]+\.json$ ]]; then
      echo "Release request files are append-only; refusing rename/copy $old_path -> $new_path." >&2
      exit 1
    fi
    continue
  fi
  [[ "$changed_paths" =~ ^releases/requests/[^/]+\.json$ ]] || continue
  if [ "$status" != "A" ]; then
    echo "Release request files are append-only; refusing $status for $changed_paths." >&2
    exit 1
  fi
  requests+=("$changed_paths")
done
if [ "${#requests[@]}" -eq 0 ]; then echo "No new release requests in this push."; exit 0; fi
for request in "${requests[@]}"; do
  kind="$(jq -r '.kind // "project"' "$request")"
  if [ "$kind" = "project" ]; then
    entity_id="$(jq -r '.project_id // empty' "$request")"
    manifest_file="projects/$entity_id/project.json"
    expected_file="$entity_id-v$(jq -r '.version // empty' "$request").json"
    manifest_version_field="current_version"
  elif [ "$kind" = "capability" ]; then
    entity_id="$(jq -r '.capability_id // empty' "$request")"
    manifest_file="capabilities/$entity_id/capability.json"
    expected_file="capability-$entity_id-v$(jq -r '.version // empty' "$request").json"
    manifest_version_field="version"
  else
    echo "Unsupported release kind in $request: $kind"; exit 1
  fi
  version="$(jq -r '.version // empty' "$request")"
  filename="$(basename "$request")"
  [[ "$entity_id" =~ ^[a-z0-9]+(-[a-z0-9]+)*$ ]] || { echo "Invalid $kind ID in $request"; exit 1; }
  [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Invalid version in $request"; exit 1; }
  [ "$filename" = "$expected_file" ] || { echo "Request filename must be $expected_file"; exit 1; }
  [ -f "$manifest_file" ] || { echo "Missing $manifest_file"; exit 1; }
  jq -e --arg version "$version" --arg field "$manifest_version_field" '.[$field] == $version' "$manifest_file" >/dev/null || { echo "$kind version does not match request $request"; exit 1; }
  tag="$kind/$entity_id/v$version"
  if [ "$kind" = "project" ]; then
    publish="$(jq -r 'if has("publish") then .publish else false end' "$request")"
    [ "$publish" = "true" ] || [ "$publish" = "false" ] || { echo "publish must be a boolean in $request"; exit 1; }
    if [ "$publish" = "true" ]; then
      jq -e --arg id "$entity_id" --arg version "$version" --arg tag "$tag" 'any(.projects[]?; .project_id == $id and .version == $version and .tag == $tag)' releases/portfolio.json >/dev/null || {
        echo "A publish request must include its exact portfolio selection in the reviewed PR."; exit 1;
      }
      jq -e '(.title | type == "string" and length > 0) and (.summary | type == "string" and length > 0) and (.category | type == "string" and length > 0)' "$manifest_file" >/dev/null || {
        echo "Published project metadata requires non-empty title, summary and category."; exit 1;
      }
    fi
  fi
  if git show-ref --verify --quiet "refs/tags/$tag"; then
    existing_sha="$(git rev-list -n 1 "$tag")"
    [ "$existing_sha" = "$after" ] || { echo "Refusing to move existing immutable tag $tag"; exit 1; }
    echo "Release tag $tag already exists at this commit; continuing idempotently."
  else
    git tag -a "$tag" "$after" -m "Release $kind $entity_id v$version"
    git push origin "refs/tags/$tag"
    echo "Created immutable release tag $tag at $after"
  fi
done
echo "Release tags are ready. Project portfolio selection, when requested, was already reviewed in the merged PR."
