#!/usr/bin/env bash

set -eo pipefail

ENV_FILE="$(printenv ENV_FILE || printf '.env.preview')"
ONLY_NAME="$1"

if [[ ! -f "$ENV_FILE" ]]; then
    echo "ERROR: Environment file not found: $ENV_FILE"
    exit 1
fi

command -v gh >/dev/null 2>&1 || { echo "ERROR: GitHub CLI (gh) not installed"; exit 1; }
command -v python3 >/dev/null 2>&1 || { echo "ERROR: Python3 not installed"; exit 1; }
gh auth status >/dev/null 2>&1 || { echo "ERROR: GitHub CLI authentication failed"; exit 1; }

eval "$(
python3 - "$ENV_FILE" <<'PY'
import shlex
import sys

mapping = {
    "MIGRATE_VARS_SOURCE_REPO": "SOURCE_REPO",
    "MIGRATE_VARS_TARGET_REPO": "TARGET_REPO",
    "MIGRATE_VARS_GITHUB_ENVIRONMENT": "GITHUB_ENVIRONMENT",
}
config = {}
with open(sys.argv[1], encoding="utf-8-sig") as stream:
    for raw in stream:
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[7:].lstrip()
        if "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        if key not in mapping:
            continue
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
            value = value[1:-1]
        config[mapping[key]] = value

for key, value in config.items():
    print(f"{key}={shlex.quote(value)}")
PY
)"

if [[ -z "$SOURCE_REPO" || -z "$TARGET_REPO" || -z "$GITHUB_ENVIRONMENT" ]]; then
    echo "ERROR: MIGRATE_VARS_SOURCE_REPO, MIGRATE_VARS_TARGET_REPO and MIGRATE_VARS_GITHUB_ENVIRONMENT are required."
    exit 1
fi

echo "Source      : $SOURCE_REPO"
echo "Destination : $TARGET_REPO"
echo "Environment : $GITHUB_ENVIRONMENT"
echo "Env file    : $ENV_FILE"
if [[ -n "$ONLY_NAME" ]]; then
    echo "Filter      : $ONLY_NAME"
else
    echo "Filter      : ALL"
fi

gh repo view "$SOURCE_REPO" >/dev/null
gh repo view "$TARGET_REPO" >/dev/null

get_env_value() {
    python3 - "$1" "$ENV_FILE" <<'PY'
import sys

key, path = sys.argv[1], sys.argv[2]
with open(path, encoding="utf-8-sig") as stream:
    for raw in stream:
        line = raw.rstrip("\r\n")
        stripped = line.lstrip()
        if not stripped or stripped.startswith("#"):
            continue
        if stripped.startswith("export "):
            stripped = stripped[7:].lstrip()
        if "=" not in stripped:
            continue
        name, value = stripped.split("=", 1)
        if name.strip() != key:
            continue
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
            value = value[1:-1]
        sys.stdout.write(value)
        sys.exit(0)
sys.exit(1)
PY
}

VARIABLES=$(gh variable list -R "$SOURCE_REPO" -e "$GITHUB_ENVIRONMENT" --json name --jq '.[].name')
ENVIRONMENT_SECRETS=$(gh secret list -R "$SOURCE_REPO" -e "$GITHUB_ENVIRONMENT" --json name --jq '.[].name')
REPOSITORY_SECRETS=$(gh secret list -R "$SOURCE_REPO" --json name --jq '.[].name')
# Creator Workspace may store reusable deployment credentials at repository scope.
# Import both scopes into the consumer Environment; environment-scoped names are
# listed first and duplicate names are processed only once.
SECRETS=$(printf '%s\n%s\n' "$ENVIRONMENT_SECRETS" "$REPOSITORY_SECRETS" | awk 'NF && !seen[$0]++')

VAR_COPIED=0
VAR_SKIPPED=0
VAR_FAILED=0
SECRET_COPIED=0
SECRET_SKIPPED=0
SECRET_FAILED=0
VARIABLES_VERIFIED=0
VARIABLES_UNVERIFIED=0
SECRETS_VERIFIED=0
SECRETS_UNVERIFIED=0
EXPECTED_VARIABLES=""
EXPECTED_SECRETS=""

echo ""
echo "========== VARIABLES =========="
while IFS= read -r NAME; do
    [[ -z "$NAME" ]] && continue
    [[ -n "$ONLY_NAME" && "$NAME" != "$ONLY_NAME" ]] && continue

    if ! VALUE=$(get_env_value "$NAME"); then
        echo "SKIP VARIABLE: $NAME not found in $ENV_FILE"
        ((VAR_SKIPPED+=1))
        continue
    fi
    if [[ -z "$VALUE" ]]; then
        echo "SKIP VARIABLE: $NAME has an empty value in $ENV_FILE"
        ((VAR_SKIPPED+=1))
        continue
    fi

    echo "COPY VARIABLE: $NAME"
    if printf '%s' "$VALUE" | gh variable set "$NAME" -R "$TARGET_REPO" -e "$GITHUB_ENVIRONMENT"; then
        ((VAR_COPIED+=1))
        EXPECTED_VARIABLES="$EXPECTED_VARIABLES $NAME"
    else
        echo "FAILED VARIABLE: $NAME"
        ((VAR_FAILED+=1))
    fi
done <<< "$VARIABLES"

echo ""
echo "========== SECRETS =========="
while IFS= read -r NAME; do
    [[ -z "$NAME" ]] && continue
    [[ -n "$ONLY_NAME" && "$NAME" != "$ONLY_NAME" ]] && continue

    if ! VALUE=$(get_env_value "$NAME"); then
        echo "SKIP SECRET: $NAME not found in $ENV_FILE"
        ((SECRET_SKIPPED+=1))
        continue
    fi
    if [[ -z "$VALUE" ]]; then
        echo "SKIP SECRET: $NAME has an empty value in $ENV_FILE"
        ((SECRET_SKIPPED+=1))
        continue
    fi

    echo "COPY SECRET: $NAME"
    if printf '%s' "$VALUE" | gh secret set "$NAME" -R "$TARGET_REPO" -e "$GITHUB_ENVIRONMENT"; then
        ((SECRET_COPIED+=1))
        EXPECTED_SECRETS="$EXPECTED_SECRETS $NAME"
    else
        echo "FAILED SECRET: $NAME"
        ((SECRET_FAILED+=1))
    fi
done <<< "$SECRETS"

echo ""
echo "========== TARGET VERIFICATION =========="
TARGET_VARIABLES=$(gh variable list -R "$TARGET_REPO" -e "$GITHUB_ENVIRONMENT" --json name --jq '.[].name')
TARGET_SECRETS=$(gh secret list -R "$TARGET_REPO" -e "$GITHUB_ENVIRONMENT" --json name --jq '.[].name')

for NAME in $EXPECTED_VARIABLES; do
    if grep -Fxq -- "$NAME" <<< "$TARGET_VARIABLES"; then
        echo "VERIFIED VARIABLE: $NAME exists in target environment"
        ((VARIABLES_VERIFIED+=1))
    else
        echo "NOT VERIFIED VARIABLE: $NAME is missing from target environment"
        ((VARIABLES_UNVERIFIED+=1))
    fi
done

for NAME in $EXPECTED_SECRETS; do
    if grep -Fxq -- "$NAME" <<< "$TARGET_SECRETS"; then
        echo "VERIFIED SECRET: $NAME exists in target environment"
        ((SECRETS_VERIFIED+=1))
    else
        echo "NOT VERIFIED SECRET: $NAME is missing from target environment"
        ((SECRETS_UNVERIFIED+=1))
    fi
done

if [[ -n "$ONLY_NAME" ]] && ! grep -Fxq -- "$ONLY_NAME" <<< "$VARIABLES" && ! grep -Fxq -- "$ONLY_NAME" <<< "$SECRETS"; then
    echo "WARNING: $ONLY_NAME does not exist in source variables or secrets."
fi

echo ""
echo "========== MIGRATION SUMMARY =========="
echo "Variables copied : $VAR_COPIED"
echo "Variables skipped: $VAR_SKIPPED"
echo "Variables failed : $VAR_FAILED"
echo "Secrets copied   : $SECRET_COPIED"
echo "Secrets skipped  : $SECRET_SKIPPED"
echo "Secrets failed   : $SECRET_FAILED"
echo "Target variables verified   : $VARIABLES_VERIFIED"
echo "Target variables unverified : $VARIABLES_UNVERIFIED"
echo "Target secrets verified     : $SECRETS_VERIFIED"
echo "Target secrets unverified   : $SECRETS_UNVERIFIED"
echo "Target verification checks names only; GitHub does not expose secret values."
echo "Source repository was NOT modified."

if (( VAR_FAILED > 0 || SECRET_FAILED > 0 || VARIABLES_UNVERIFIED > 0 || SECRETS_UNVERIFIED > 0 )); then
    exit 1
fi
