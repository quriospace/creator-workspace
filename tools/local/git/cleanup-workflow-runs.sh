
#!/usr/bin/env bash
set -euo pipefail

# Usage:
# ./cleanup-workflow-runs.sh OWNER/REPO WORKFLOW
# Example:
# ./cleanup-workflow-runs.sh myuser/myrepo ci.yml

REPO="${1:?Usage: $0 OWNER/REPO WORKFLOW}"
WORKFLOW="${2:?Please provide workflow filename or ID}"

command -v gh >/dev/null 2>&1 || {
  echo "Error: GitHub CLI (gh) is not installed."
  exit 1
}

gh auth status >/dev/null

TMP_FILE=$(mktemp)
trap 'rm -f "$TMP_FILE"' EXIT

echo "Fetching workflow runs for $WORKFLOW..."

gh api --paginate \
  "repos/$REPO/actions/workflows/$WORKFLOW/runs?per_page=100" \
  --jq '.workflow_runs[].id' > "$TMP_FILE"

TOTAL=$(wc -l < "$TMP_FILE" | tr -d ' ')

if [[ "$TOTAL" -eq 0 ]]; then
  echo "No workflow runs found."
  exit 0
fi

echo "Found $TOTAL workflow runs in $REPO."
read -r -p "Are you sure you want to delete all $TOTAL runs? (yes/no): " CONFIRM

if [[ "$CONFIRM" != "yes" ]]; then
  echo "Cancelled."
  exit 0
fi

COUNT=0

while IFS= read -r RUN_ID; do
  [[ -z "$RUN_ID" ]] && continue

  gh api --method DELETE \
    "repos/$REPO/actions/runs/$RUN_ID"

  COUNT=$((COUNT + 1))
  echo "Deleted run $RUN_ID ($COUNT/$TOTAL)"

done < "$TMP_FILE"

echo "Cleanup complete! Deleted $COUNT workflow runs."
