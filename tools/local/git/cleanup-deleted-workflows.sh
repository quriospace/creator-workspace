#!/usr/bin/env bash
set -euo pipefail

# Usage: ./cleanup-deleted-workflows.sh OWNER/REPO

GH_BIN="$(command -v gh)"
RM_BIN="$(command -v rm)"

if [[ -z "$GH_BIN" || -z "$RM_BIN" ]]; then
    echo "Cannot locate gh or rm"
    exit 1
fi

REPO="${1:?Usage: $0 OWNER/REPO}"

echo "Checking workflows in $REPO..."

# Get IDs of currently existing workflows
EXISTING=$(mktemp)
RUNS=$(mktemp)
trap '"$RM_BIN" -f "$EXISTING" "$RUNS" "${RUNS}.deleted"' EXIT

gh api --paginate \
  "repos/$REPO/actions/workflows?per_page=100" \
  --jq '.workflows[].id' | sort -u > "$EXISTING"

# Get all workflow runs
gh api --paginate \
  "repos/$REPO/actions/runs?per_page=100" \
  --jq '.workflow_runs[] | [.id, .workflow_id, .name, .path] | @tsv' \
  > "$RUNS"

# Find runs whose workflow IDs no longer exist
awk -F '\t' '
  NR == FNR { existing[$1] = 1; next }
  !($2 in existing) {
    print $1 "\t" $2 "\t" $3 "\t" $4
  }
' "$EXISTING" "$RUNS" > "${RUNS}.deleted"

DELETED="${RUNS}.deleted"

TOTAL=$(wc -l < "$DELETED" | tr -d ' ')

if [[ "$TOTAL" -eq 0 ]]; then
  echo "No runs from deleted workflows found."
  exit 0
fi

echo ""
echo "Runs belonging to deleted workflows:"
column -t -s $'\t' "$DELETED" || cat "$DELETED"

echo ""
echo "Found $TOTAL runs."

read -r -p "Delete these runs permanently? (yes/no): " CONFIRM

[[ "$CONFIRM" == "yes" ]] || {
  echo "Cancelled."
  exit 0
}

COUNT=0

while IFS=$'\t' read -r RUN_ID WORKFLOW_ID NAME PATH; do
    [[ -z "$RUN_ID" ]] && continue

    "$GH_BIN" api --method DELETE \
        "repos/$REPO/actions/runs/$RUN_ID"

    COUNT=$((COUNT + 1))
    echo "Deleted run $RUN_ID ($COUNT/$TOTAL)"

done < "$DELETED"

echo "Cleanup complete: $COUNT runs deleted."