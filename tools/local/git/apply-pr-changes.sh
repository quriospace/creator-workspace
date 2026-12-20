#!/usr/bin/env bash
set -euo pipefail

# Applies selected file snapshots from a PR as one local commit; it does not replay the PR's original commits.

usage() {
  cat <<'EOF'
Usage:
  apply-pr-changes.sh <PR_NUMBER> [START_COMMIT] [OPTIONS]

Arguments:
  PR_NUMBER              GitHub PR number
  START_COMMIT           Optional starting commit hash (inclusive)

Options:
  --start-commit HASH    Alternative way to specify starting commit
  --include-path PATH    Include file or folder (repeatable)
  --include-ext REGEX    Include extensions matching regex (repeatable)
  --exclude-path PATH    Exclude file or folder (repeatable)
  --exclude-ext REGEX    Exclude extensions matching regex (repeatable)
  --dry-run              Show selected files without changing files or creating a commit
  -h, --help             Show help

Examples:

  # Entire PR
  ./apply-pr-changes.sh 52

  # Start from a specific PR commit (inclusive)
  ./apply-pr-changes.sh 52 abc1234

  # Using named argument
  ./apply-pr-changes.sh 52 --start-commit abc1234

  # Multiple paths
  ./apply-pr-changes.sh 52 \
    --include-path src/ \
    --include-path tests/ \
    --include-path package.json

  # Extension filtering
  ./apply-pr-changes.sh 52 \
    --include-ext '^(js|ts|json)$' \
    --exclude-ext '^(lock|snap)$'

  # Combined filtering
  ./apply-pr-changes.sh 52 abc1234 \
    --include-path src/ \
    --include-path .github/ \
    --include-ext '^(json|yml|yaml)$' \
    --exclude-path src/generated/ \
    --exclude-path docs/ \
    --exclude-ext '^(lock|snap)$'
EOF
}

# --------------------------------------------------
# Arguments
# --------------------------------------------------

PR_NUMBER="${1:-}"

if [[ -z "$PR_NUMBER" ]]; then
  usage
  exit 1
fi

if [[ ! "$PR_NUMBER" =~ ^[1-9][0-9]*$ ]]; then
  echo "Error: Invalid PR number."
  exit 1
fi

shift

START_COMMIT=""
DRY_RUN=0

INCLUDE_PATHS=()
INCLUDE_EXTS=()
EXCLUDE_PATHS=()
EXCLUDE_EXTS=()

INCLUDE_COUNT=0
INCLUDE_EXT_COUNT=0
EXCLUDE_PATH_COUNT=0
EXCLUDE_EXT_COUNT=0

# Support optional positional starting commit.
if (($#)) && [[ "$1" != --* && "$1" != "-h" ]]; then
  START_COMMIT="$1"
  shift
fi

while (($#)); do
  case "$1" in
    --start-commit)
      (($# >= 2)) || { echo "Missing commit hash"; exit 1; }
      [[ -z "$START_COMMIT" ]] || {
        echo "Error: Starting commit specified more than once."
        exit 1
      }
      START_COMMIT="$2"
      shift 2
      ;;

    --include-path)
      (($# >= 2)) || { echo "Missing include path"; exit 1; }
      INCLUDE_PATHS+=("$2")
      INCLUDE_COUNT=$((INCLUDE_COUNT + 1))
      shift 2
      ;;

    --include-ext)
      (($# >= 2)) || { echo "Missing include regex"; exit 1; }
      INCLUDE_EXTS+=("$2")
      INCLUDE_EXT_COUNT=$((INCLUDE_EXT_COUNT + 1))
      shift 2
      ;;

    --exclude-path)
      (($# >= 2)) || { echo "Missing exclude path"; exit 1; }
      EXCLUDE_PATHS+=("$2")
      EXCLUDE_PATH_COUNT=$((EXCLUDE_PATH_COUNT + 1))
      shift 2
      ;;

    --exclude-ext)
      (($# >= 2)) || { echo "Missing exclude regex"; exit 1; }
      EXCLUDE_EXTS+=("$2")
      EXCLUDE_EXT_COUNT=$((EXCLUDE_EXT_COUNT + 1))
      shift 2
      ;;

    --dry-run)
      DRY_RUN=1
      shift
      ;;

    -h|--help)
      usage
      exit 0
      ;;

    *)
      echo "Unknown option: $1"
      usage
      exit 1
      ;;
  esac
done

# --------------------------------------------------
# Validate regex expressions
# --------------------------------------------------

validate_regex() {
  local regex="$1"
  local status=0

  if [[ "" =~ $regex ]]; then
    status=0
  else
    status=$?
  fi

  if ((status == 2)); then
    echo "Error: Invalid extension regex: $regex"
    exit 1
  fi
}

for ((i = 0; i < INCLUDE_EXT_COUNT; i++)); do
  validate_regex "${INCLUDE_EXTS[$i]}"
done

for ((i = 0; i < EXCLUDE_EXT_COUNT; i++)); do
  validate_regex "${EXCLUDE_EXTS[$i]}"
done

# --------------------------------------------------
# Git validation
# --------------------------------------------------

REPO_ROOT=$(git rev-parse --show-toplevel)
cd "$REPO_ROOT"

if [[ -n "$(git status --porcelain)" ]]; then
  echo "Error: Working tree is not clean."
  exit 1
fi

CURRENT_BRANCH=$(git branch --show-current)

if [[ -z "$CURRENT_BRANCH" ]]; then
  echo "Error: Detached HEAD. Check out a branch first."
  exit 1
fi

DEFAULT_BRANCH=${DEFAULT_BRANCH:-main}
if [[ "$CURRENT_BRANCH" == "$DEFAULT_BRANCH" || "$CURRENT_BRANCH" == "main" || "$CURRENT_BRANCH" == "master" ]]; then
  echo "Error: Refusing to apply PR changes directly to the default/protected branch '$CURRENT_BRANCH'. Check out a task branch first."
  exit 1
fi

echo "Target branch: $CURRENT_BRANCH"
echo "Fetching PR #$PR_NUMBER..."

git fetch origin "pull/$PR_NUMBER/head"

PR_HEAD=$(git rev-parse FETCH_HEAD)

# --------------------------------------------------
# Determine starting point
# --------------------------------------------------

if [[ -n "$START_COMMIT" ]]; then

  if ! START_COMMIT=$(git rev-parse --verify "${START_COMMIT}^{commit}" 2>/dev/null); then
    echo "Error: Invalid starting commit."
    exit 1
  fi

  if ! git merge-base --is-ancestor "$START_COMMIT" "$PR_HEAD"; then
    echo "Error: Starting commit is not an ancestor of the PR head."
    exit 1
  fi

  if ! DIFF_BASE=$(git rev-parse "${START_COMMIT}^" 2>/dev/null); then
    echo "Error: Starting commit has no parent."
    exit 1
  fi

  echo "Starting commit: $START_COMMIT"

else

  DIFF_BASE=$(git merge-base HEAD "$PR_HEAD")

  echo "Starting from PR merge base: $DIFF_BASE"

fi

echo "PR head: $PR_HEAD"

COMMIT_COUNT=$(git rev-list --count "$DIFF_BASE..$PR_HEAD")
echo "Commits in selected range: $COMMIT_COUNT"

if ((COMMIT_COUNT == 0)); then
  echo "Error: No commits in selected range."
  exit 1
fi

# --------------------------------------------------
# Filtering helpers
# --------------------------------------------------

matches_path() {
  local file="$1"
  local path="${2%/}"

  [[ -n "$path" ]] &&
    [[ "$file" == "$path" || "$file" == "$path/"* ]]
}

matches_any_path() {
  local file="$1"
  shift

  local path

  for path in "$@"; do
    if matches_path "$file" "$path"; then
      return 0
    fi
  done

  return 1
}

get_extension() {
  local filename="${1##*/}"

  if [[ "$filename" == *.* ]]; then
    printf '%s' "${filename##*.}"
  fi
}

matches_any_regex() {
  local value="$1"
  shift

  local regex

  for regex in "$@"; do
    if [[ "$value" =~ $regex ]]; then
      return 0
    fi
  done

  return 1
}

# --------------------------------------------------
# Collect changed files
# --------------------------------------------------

TEMP_FILE=$(mktemp)
trap 'rm -f "$TEMP_FILE"' EXIT

git diff --no-renames --name-only -z \
  "$DIFF_BASE" "$PR_HEAD" > "$TEMP_FILE"

CHANGED_FILES=()
CHANGED_COUNT=0

while IFS= read -r -d '' file; do
  CHANGED_FILES[$CHANGED_COUNT]="$file"
  CHANGED_COUNT=$((CHANGED_COUNT + 1))
done < "$TEMP_FILE"

HAS_INCLUDES=0

if ((INCLUDE_COUNT + INCLUDE_EXT_COUNT > 0)); then
  HAS_INCLUDES=1
fi

# --------------------------------------------------
# Apply filters
# --------------------------------------------------

SELECTED_FILES=()
SELECTED_COUNT=0

for ((i = 0; i < CHANGED_COUNT; i++)); do

  file="${CHANGED_FILES[$i]}"
  extension=$(get_extension "$file")

  # Exclusions always win.
  if ((EXCLUDE_PATH_COUNT > 0)) && matches_any_path "$file" "${EXCLUDE_PATHS[@]}"; then
    continue
  fi

  if ((EXCLUDE_EXT_COUNT > 0)) && matches_any_regex "$extension" "${EXCLUDE_EXTS[@]}"; then
    continue
  fi

  # Inclusion filters use OR logic.
  if ((HAS_INCLUDES)); then

    included=0

    if ((INCLUDE_COUNT > 0)) && matches_any_path "$file" "${INCLUDE_PATHS[@]}"; then
      included=1
    elif ((INCLUDE_EXT_COUNT > 0)) && matches_any_regex "$extension" "${INCLUDE_EXTS[@]}"; then
      included=1
    fi

    ((included)) || continue
  fi

  SELECTED_FILES[$SELECTED_COUNT]="$file"
  SELECTED_COUNT=$((SELECTED_COUNT + 1))

done

if ((SELECTED_COUNT == 0)); then
  echo "No matching PR changes found."
  exit 0
fi

# --------------------------------------------------
# Display selection
# --------------------------------------------------

echo
echo "Selected $SELECTED_COUNT files:"
echo "--------------------------------"

for ((i = 0; i < SELECTED_COUNT; i++)); do
  printf '  %s\n' "${SELECTED_FILES[$i]}"
done

echo "--------------------------------"

if ((DRY_RUN)); then
  echo "Dry run: no files changed and no commit created."
  exit 0
fi

# --------------------------------------------------
# Apply selected files from PR tree
# --------------------------------------------------

echo "Applying selected PR files..."

for ((i = 0; i < SELECTED_COUNT; i++)); do

  file="${SELECTED_FILES[$i]}"
  pathspec=":(literal)$file"

  if git cat-file -e "$PR_HEAD:$file" 2>/dev/null; then

    # Checkout exact file version from PR.
    git checkout "$PR_HEAD" -- "$pathspec"

  else

    # File was deleted in PR.
    git rm -f --ignore-unmatch -- "$pathspec"

  fi

done

# --------------------------------------------------
# Create single commit
# --------------------------------------------------

if git diff --cached --quiet; then
  echo "No applicable changes."
  exit 0
fi

COMMIT_MESSAGE="temp: Apply PR #$PR_NUMBER"

if [[ -n "$START_COMMIT" ]]; then
  COMMIT_MESSAGE="$COMMIT_MESSAGE from ${START_COMMIT:0:8}"
fi

git commit -m "$COMMIT_MESSAGE"

echo
echo "Successfully applied PR #$PR_NUMBER."
echo "Target branch: $CURRENT_BRANCH"
echo "Files applied: $SELECTED_COUNT"
echo
git log -1 --oneline
