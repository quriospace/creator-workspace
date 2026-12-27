
#!/usr/bin/env bash

set -euo pipefail

# ==========================================
# CONFIGURATION
# ==========================================

ENV_FILE="${ENV_FILE:-.env.preview}"

# Optional argument: migrate only one variable/secret
ONLY_NAME="${1:-}"

# ==========================================
# VALIDATION
# ==========================================

if [[ ! -f "$ENV_FILE" ]]; then
    echo "ERROR: Environment file not found: $ENV_FILE"
    exit 1
fi

command -v gh >/dev/null 2>&1 || {
    echo "ERROR: GitHub CLI (gh) not installed"
    exit 1
}

command -v python3 >/dev/null 2>&1 || {
    echo "ERROR: Python3 not installed"
    exit 1
}

gh auth status >/dev/null 2>&1 || {
    echo "ERROR: GitHub CLI authentication failed"
    exit 1
}

# ==========================================
# LOAD MIGRATION CONFIGURATION
# ==========================================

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

with open(sys.argv[1], encoding="utf-8-sig") as f:
    for line in f:
        line = line.strip()

        if not line or line.startswith("#"):
            continue

        if line.startswith("export "):
            line = line[7:].lstrip()

        if "=" not in line:
            continue

        key, value = line.split("=", 1)
        key = key.strip()

        if key in mapping:
            value = value.strip()

            if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
                value = value[1:-1]

            config[mapping[key]] = value

for key, value in config.items():
    print(f"{key}={shlex.quote(value)}")
PY
)"

: "${SOURCE_REPO:?MIGRATE_VARS_SOURCE_REPO missing}"
: "${TARGET_REPO:?MIGRATE_VARS_TARGET_REPO missing}"
: "${GITHUB_ENVIRONMENT:?MIGRATE_VARS_GITHUB_ENVIRONMENT missing}"

# ==========================================
# DISPLAY CONFIGURATION
# ==========================================

echo ""
echo "=========================================="
echo "GITHUB VARIABLE + SECRET MIGRATION"
echo "=========================================="
echo "Source      : $SOURCE_REPO"
echo "Destination : $TARGET_REPO"
echo "Environment : $GITHUB_ENVIRONMENT"
echo "Env file    : $ENV_FILE"

if [[ -n "$ONLY_NAME" ]]; then
    echo "Filter      : $ONLY_NAME"
else
    echo "Filter      : ALL"
fi

echo "=========================================="

# ==========================================
# CHECK REPOSITORY ACCESS
# ==========================================

echo ""
echo "Checking repository access..."

gh repo view "$SOURCE_REPO" >/dev/null
gh repo view "$TARGET_REPO" >/dev/null

# ==========================================
# GET VALUE FROM ENV FILE
# ==========================================

get_env_value() {
    python3 - "$1" "$ENV_FILE" <<'PY'
import sys

key = sys.argv[1]
path = sys.argv[2]

with open(path, "r", encoding="utf-8-sig") as f:
    for line in f:
        line = line.rstrip("\r\n")
        stripped = line.lstrip()

        if not stripped or stripped.startswith("#"):
            continue

        if stripped.startswith("export "):
            stripped = stripped[7:].lstrip()

        if "=" not in stripped:
            continue

        name, value = stripped.split("=", 1)

        if name.strip() == key:
            value = value.strip()

            if (
                len(value) >= 2
                and value[0] == value[-1]
                and value[0] in ("'", '"')
            ):
                value = value[1:-1]

            sys.stdout.write(value)
            sys.exit(0)

sys.exit(1)
PY
}

# ==========================================
# FETCH SOURCE VARIABLES AND SECRETS
# ==========================================

echo ""
echo "Fetching source variables..."

VARIABLES=$(gh variable list \
    -R "$SOURCE_REPO" \
    -e "$GITHUB_ENVIRONMENT" \
    --json name \
    --jq '.[].name')

echo "Fetching source secrets..."

SECRETS=$(gh secret list \
    -R "$SOURCE_REPO" \
    -e "$GITHUB_ENVIRONMENT" \
    --json name \
    --jq '.[].name')

# ==========================================
# MIGRATION COUNTERS
# ==========================================

VAR_COPIED=0
VAR_SKIPPED=0
VAR_FAILED=0

SECRET_COPIED=0
SECRET_SKIPPED=0
SECRET_FAILED=0

EXPECTED_VARIABLES=""
EXPECTED_SECRETS=""
VARIABLES_VERIFIED=0
SECRETS_VERIFIED=0
VARIABLES_UNVERIFIED=0
SECRETS_UNVERIFIED=0

# ==========================================
# MIGRATE VARIABLES
# ==========================================

echo ""
echo "========== VARIABLES =========="

while IFS= read -r NAME; do

    [[ -z "$NAME" ]] && continue

    # Optional single-variable filter
    if [[ -n "$ONLY_NAME" && "$NAME" != "$ONLY_NAME" ]]; then
        continue
    fi

    if VALUE=$(get_env_value "$NAME"); then

        if [[ -z "$VALUE" ]]; then
            echo "SKIP: $NAME has an empty value in $ENV_FILE"
            ((VAR_SKIPPED+=1))
            continue
        fi

        echo "COPY VARIABLE: $NAME (length: ${#VALUE})"

        if printf '%s' "$VALUE" | gh variable set "$NAME" \
            -R "$TARGET_REPO" \
            -e "$GITHUB_ENVIRONMENT"; then

            ((VAR_COPIED+=1))
            EXPECTED_VARIABLES="${EXPECTED_VARIABLES}${EXPECTED_VARIABLES:+
            echo "FAILED VARIABLE: $NAME"
            ((VAR_FAILED+=1))
        fi

    else
        echo "SKIP VARIABLE: $NAME not found in $ENV_FILE"
        ((VAR_SKIPPED+=1))
    fi

done <<< "$VARIABLES"

# ==========================================
# MIGRATE SECRETS
# ==========================================

echo ""
echo "========== SECRETS =========="

while IFS= read -r NAME; do

    [[ -z "$NAME" ]] && continue

    # Optional single-variable filter
    if [[ -n "$ONLY_NAME" && "$NAME" != "$ONLY_NAME" ]]; then
        continue
    fi

    if VALUE=$(get_env_value "$NAME"); then

        if [[ -z "$VALUE" ]]; then
            echo "SKIP SECRET: $NAME has an empty value in $ENV_FILE"
            ((SECRET_SKIPPED+=1))
            continue
        fi

        echo "COPY SECRET: $NAME (length: ${#VALUE})"

        if printf '%s' "$VALUE" | gh secret set "$NAME" \
            -R "$TARGET_REPO" \
            -e "$GITHUB_ENVIRONMENT"; then

            ((SECRET_COPIED+=1))
            EXPECTED_SECRETS="${EXPECTED_SECRETS}${EXPECTED_SECRETS:+
            echo "FAILED SECRET: $NAME"
            ((SECRET_FAILED+=1))
        fi

    else
        echo "SKIP SECRET: $NAME not found in $ENV_FILE"
        ((SECRET_SKIPPED+=1))
    fi

done <<< "$SECRETS"

# ==========================================
# VERIFY TARGET NAMES
# ==========================================

echo ""
echo "========== TARGET VERIFICATION =========="

TARGET_VARIABLES=$(gh variable list \
    -R "$TARGET_REPO" \
    -e "$GITHUB_ENVIRONMENT" \
    --json name \
    --jq '.[].name')

TARGET_SECRETS=$(gh secret list \
    -R "$TARGET_REPO" \
    -e "$GITHUB_ENVIRONMENT" \
    --json name \
    --jq '.[].name')

while IFS= read -r NAME; do
    [[ -z "$NAME" ]] && continue

    if grep -Fxq -- "$NAME" <<< "$TARGET_VARIABLES"; then
        echo "VERIFIED VARIABLE: $NAME exists in target environment"
        ((VARIABLES_VERIFIED+=1))
    else
        echo "NOT VERIFIED VARIABLE: $NAME is missing from target environment"
        ((VARIABLES_UNVERIFIED+=1))
    fi
done <<< "$EXPECTED_VARIABLES"

while IFS= read -r NAME; do
    [[ -z "$NAME" ]] && continue

    if grep -Fxq -- "$NAME" <<< "$TARGET_SECRETS"; then
        echo "VERIFIED SECRET: $NAME exists in target environment"
        ((SECRETS_VERIFIED+=1))
    else
        echo "NOT VERIFIED SECRET: $NAME is missing from target environment"
        ((SECRETS_UNVERIFIED+=1))
    fi
done <<< "$EXPECTED_SECRETS"

# ==========================================
# CHECK SINGLE-VARIABLE FILTER
# ==========================================

if [[ -n "$ONLY_NAME" ]]; then
    if ! grep -Fxq "$ONLY_NAME" <<< "$VARIABLES" &&
       ! grep -Fxq "$ONLY_NAME" <<< "$SECRETS"; then
        echo ""
        echo "WARNING: $ONLY_NAME does not exist in source variables or secrets."
    fi
fi

# ==========================================
# SUMMARY
# ==========================================

echo ""
echo "=========================================="
echo "MIGRATION SUMMARY"
echo "=========================================="

echo "Variables copied : $VAR_COPIED"
echo "Variables skipped: $VAR_SKIPPED"
echo "Variables failed : $VAR_FAILED"

echo "Secrets copied   : $SECRET_COPIED"
echo "Secrets skipped  : $SECRET_SKIPPED"
echo "Secrets failed   : $SECRET_FAILED"

echo ""
echo "Target variables verified   : $VARIABLES_VERIFIED"
echo "Target variables unverified : $VARIABLES_UNVERIFIED"
echo "Target secrets verified     : $SECRETS_VERIFIED"
echo "Target secrets unverified   : $SECRETS_UNVERIFIED"

echo "=========================================="
echo "Source repository was NOT modified."
echo "Target verification checks names only; GitHub does not expose secret values."
echo "=========================================="

if (( VAR_FAILED > 0 || SECRET_FAILED > 0 || VARIABLES_UNVERIFIED > 0 || SECRETS_UNVERIFIED > 0 )); then
    exit 1
fi
\n'}$NAME"
        else
            echo "FAILED VARIABLE: $NAME"
            ((VAR_FAILED+=1))
        fi

    else
        echo "SKIP VARIABLE: $NAME not found in $ENV_FILE"
        ((VAR_SKIPPED+=1))
    fi

done <<< "$VARIABLES"

# ==========================================
# MIGRATE SECRETS
# ==========================================

echo ""
echo "========== SECRETS =========="

while IFS= read -r NAME; do

    [[ -z "$NAME" ]] && continue

    # Optional single-variable filter
    if [[ -n "$ONLY_NAME" && "$NAME" != "$ONLY_NAME" ]]; then
        continue
    fi

    if VALUE=$(get_env_value "$NAME"); then

        if [[ -z "$VALUE" ]]; then
            echo "SKIP SECRET: $NAME has an empty value in $ENV_FILE"
            ((SECRET_SKIPPED+=1))
            continue
        fi

        echo "COPY SECRET: $NAME (length: ${#VALUE})"

        if printf '%s' "$VALUE" | gh secret set "$NAME" \
            -R "$TARGET_REPO" \
            -e "$GITHUB_ENVIRONMENT"; then

            ((SECRET_COPIED+=1))
        else
            echo "FAILED SECRET: $NAME"
            ((SECRET_FAILED+=1))
        fi

    else
        echo "SKIP SECRET: $NAME not found in $ENV_FILE"
        ((SECRET_SKIPPED+=1))
    fi

done <<< "$SECRETS"

# ==========================================
# CHECK SINGLE-VARIABLE FILTER
# ==========================================

if [[ -n "$ONLY_NAME" ]]; then
    if ! grep -Fxq "$ONLY_NAME" <<< "$VARIABLES" &&
       ! grep -Fxq "$ONLY_NAME" <<< "$SECRETS"; then
        echo ""
        echo "WARNING: $ONLY_NAME does not exist in source variables or secrets."
    fi
fi

# ==========================================
# SUMMARY
# ==========================================

echo ""
echo "=========================================="
echo "MIGRATION SUMMARY"
echo "=========================================="

echo "Variables copied : $VAR_COPIED"
echo "Variables skipped: $VAR_SKIPPED"
echo "Variables failed : $VAR_FAILED"

echo "Secrets copied   : $SECRET_COPIED"
echo "Secrets skipped  : $SECRET_SKIPPED"
echo "Secrets failed   : $SECRET_FAILED"

echo "=========================================="
echo "Source repository was NOT modified."
echo "=========================================="

if (( VAR_FAILED > 0 || SECRET_FAILED > 0 )); then
    exit 1
fi
\n'}$NAME"
        else
            echo "FAILED SECRET: $NAME"
            ((SECRET_FAILED+=1))
        fi

    else
        echo "SKIP SECRET: $NAME not found in $ENV_FILE"
        ((SECRET_SKIPPED+=1))
    fi

done <<< "$SECRETS"

# ==========================================
# CHECK SINGLE-VARIABLE FILTER
# ==========================================

if [[ -n "$ONLY_NAME" ]]; then
    if ! grep -Fxq "$ONLY_NAME" <<< "$VARIABLES" &&
       ! grep -Fxq "$ONLY_NAME" <<< "$SECRETS"; then
        echo ""
        echo "WARNING: $ONLY_NAME does not exist in source variables or secrets."
    fi
fi

# ==========================================
# SUMMARY
# ==========================================

echo ""
echo "=========================================="
echo "MIGRATION SUMMARY"
echo "=========================================="

echo "Variables copied : $VAR_COPIED"
echo "Variables skipped: $VAR_SKIPPED"
echo "Variables failed : $VAR_FAILED"

echo "Secrets copied   : $SECRET_COPIED"
echo "Secrets skipped  : $SECRET_SKIPPED"
echo "Secrets failed   : $SECRET_FAILED"

echo "=========================================="
echo "Source repository was NOT modified."
echo "=========================================="

if (( VAR_FAILED > 0 || SECRET_FAILED > 0 )); then
    exit 1
fi
\n'}$NAME"
        else
            echo "FAILED VARIABLE: $NAME"
            ((VAR_FAILED+=1))
        fi

    else
        echo "SKIP VARIABLE: $NAME not found in $ENV_FILE"
        ((VAR_SKIPPED+=1))
    fi

done <<< "$VARIABLES"

# ==========================================
# MIGRATE SECRETS
# ==========================================

echo ""
echo "========== SECRETS =========="

while IFS= read -r NAME; do

    [[ -z "$NAME" ]] && continue

    # Optional single-variable filter
    if [[ -n "$ONLY_NAME" && "$NAME" != "$ONLY_NAME" ]]; then
        continue
    fi

    if VALUE=$(get_env_value "$NAME"); then

        if [[ -z "$VALUE" ]]; then
            echo "SKIP SECRET: $NAME has an empty value in $ENV_FILE"
            ((SECRET_SKIPPED+=1))
            continue
        fi

        echo "COPY SECRET: $NAME (length: ${#VALUE})"

        if printf '%s' "$VALUE" | gh secret set "$NAME" \
            -R "$TARGET_REPO" \
            -e "$GITHUB_ENVIRONMENT"; then

            ((SECRET_COPIED+=1))
        else
            echo "FAILED SECRET: $NAME"
            ((SECRET_FAILED+=1))
        fi

    else
        echo "SKIP SECRET: $NAME not found in $ENV_FILE"
        ((SECRET_SKIPPED+=1))
    fi

done <<< "$SECRETS"

# ==========================================
# CHECK SINGLE-VARIABLE FILTER
# ==========================================

if [[ -n "$ONLY_NAME" ]]; then
    if ! grep -Fxq "$ONLY_NAME" <<< "$VARIABLES" &&
       ! grep -Fxq "$ONLY_NAME" <<< "$SECRETS"; then
        echo ""
        echo "WARNING: $ONLY_NAME does not exist in source variables or secrets."
    fi
fi

# ==========================================
# SUMMARY
# ==========================================

echo ""
echo "=========================================="
echo "MIGRATION SUMMARY"
echo "=========================================="

echo "Variables copied : $VAR_COPIED"
echo "Variables skipped: $VAR_SKIPPED"
echo "Variables failed : $VAR_FAILED"

echo "Secrets copied   : $SECRET_COPIED"
echo "Secrets skipped  : $SECRET_SKIPPED"
echo "Secrets failed   : $SECRET_FAILED"

echo "=========================================="
echo "Source repository was NOT modified."
echo "=========================================="

if (( VAR_FAILED > 0 || SECRET_FAILED > 0 )); then
    exit 1
fi
\\n'}$NAME"
        else
            echo "FAILED VARIABLE: $NAME"
            ((VAR_FAILED+=1))
        fi

    else
        echo "SKIP VARIABLE: $NAME not found in $ENV_FILE"
        ((VAR_SKIPPED+=1))
    fi

done <<< "$VARIABLES"

# ==========================================
# MIGRATE SECRETS
# ==========================================

echo ""
echo "========== SECRETS =========="

while IFS= read -r NAME; do

    [[ -z "$NAME" ]] && continue

    # Optional single-variable filter
    if [[ -n "$ONLY_NAME" && "$NAME" != "$ONLY_NAME" ]]; then
        continue
    fi

    if VALUE=$(get_env_value "$NAME"); then

        if [[ -z "$VALUE" ]]; then
            echo "SKIP SECRET: $NAME has an empty value in $ENV_FILE"
            ((SECRET_SKIPPED+=1))
            continue
        fi

        echo "COPY SECRET: $NAME (length: ${#VALUE})"

        if printf '%s' "$VALUE" | gh secret set "$NAME" \
            -R "$TARGET_REPO" \
            -e "$GITHUB_ENVIRONMENT"; then

            ((SECRET_COPIED+=1))
            EXPECTED_SECRETS+="${EXPECTED_SECRETS:+        else
            echo "FAILED SECRET: $NAME"
            ((SECRET_FAILED+=1))
        fi

    else
        echo "SKIP SECRET: $NAME not found in $ENV_FILE"
        ((SECRET_SKIPPED+=1))
    fi

done <<< "$SECRETS"

# ==========================================
# VERIFY TARGET NAMES
# ==========================================

echo ""
echo "========== TARGET VERIFICATION =========="

TARGET_VARIABLES=$(gh variable list \
    -R "$TARGET_REPO" \
    -e "$GITHUB_ENVIRONMENT" \
    --json name \
    --jq '.[].name')

TARGET_SECRETS=$(gh secret list \
    -R "$TARGET_REPO" \
    -e "$GITHUB_ENVIRONMENT" \
    --json name \
    --jq '.[].name')

while IFS= read -r NAME; do
    [[ -z "$NAME" ]] && continue

    if grep -Fxq -- "$NAME" <<< "$TARGET_VARIABLES"; then
        echo "VERIFIED VARIABLE: $NAME exists in target environment"
        ((VARIABLES_VERIFIED+=1))
    else
        echo "NOT VERIFIED VARIABLE: $NAME is missing from target environment"
        ((VARIABLES_UNVERIFIED+=1))
    fi
done <<< "$EXPECTED_VARIABLES"

while IFS= read -r NAME; do
    [[ -z "$NAME" ]] && continue

    if grep -Fxq -- "$NAME" <<< "$TARGET_SECRETS"; then
        echo "VERIFIED SECRET: $NAME exists in target environment"
        ((SECRETS_VERIFIED+=1))
    else
        echo "NOT VERIFIED SECRET: $NAME is missing from target environment"
        ((SECRETS_UNVERIFIED+=1))
    fi
done <<< "$EXPECTED_SECRETS"

# ==========================================
# CHECK SINGLE-VARIABLE FILTER
# ==========================================

if [[ -n "$ONLY_NAME" ]]; then
    if ! grep -Fxq "$ONLY_NAME" <<< "$VARIABLES" &&
       ! grep -Fxq "$ONLY_NAME" <<< "$SECRETS"; then
        echo ""
        echo "WARNING: $ONLY_NAME does not exist in source variables or secrets."
    fi
fi

# ==========================================
# SUMMARY
# ==========================================

echo ""
echo "=========================================="
echo "MIGRATION SUMMARY"
echo "=========================================="

echo "Variables copied : $VAR_COPIED"
echo "Variables skipped: $VAR_SKIPPED"
echo "Variables failed : $VAR_FAILED"

echo "Secrets copied   : $SECRET_COPIED"
echo "Secrets skipped  : $SECRET_SKIPPED"
echo "Secrets failed   : $SECRET_FAILED"

echo ""
echo "Target variables verified   : $VARIABLES_VERIFIED"
echo "Target variables unverified : $VARIABLES_UNVERIFIED"
echo "Target secrets verified     : $SECRETS_VERIFIED"
echo "Target secrets unverified   : $SECRETS_UNVERIFIED"

echo "=========================================="
echo "Source repository was NOT modified."
echo "Target verification checks names only; GitHub does not expose secret values."
echo "=========================================="

if (( VAR_FAILED > 0 || SECRET_FAILED > 0 || VARIABLES_UNVERIFIED > 0 || SECRETS_UNVERIFIED > 0 )); then
    exit 1
fi
\n'}$NAME"
        else
            echo "FAILED VARIABLE: $NAME"
            ((VAR_FAILED+=1))
        fi

    else
        echo "SKIP VARIABLE: $NAME not found in $ENV_FILE"
        ((VAR_SKIPPED+=1))
    fi

done <<< "$VARIABLES"

# ==========================================
# MIGRATE SECRETS
# ==========================================

echo ""
echo "========== SECRETS =========="

while IFS= read -r NAME; do

    [[ -z "$NAME" ]] && continue

    # Optional single-variable filter
    if [[ -n "$ONLY_NAME" && "$NAME" != "$ONLY_NAME" ]]; then
        continue
    fi

    if VALUE=$(get_env_value "$NAME"); then

        if [[ -z "$VALUE" ]]; then
            echo "SKIP SECRET: $NAME has an empty value in $ENV_FILE"
            ((SECRET_SKIPPED+=1))
            continue
        fi

        echo "COPY SECRET: $NAME (length: ${#VALUE})"

        if printf '%s' "$VALUE" | gh secret set "$NAME" \
            -R "$TARGET_REPO" \
            -e "$GITHUB_ENVIRONMENT"; then

            ((SECRET_COPIED+=1))
        else
            echo "FAILED SECRET: $NAME"
            ((SECRET_FAILED+=1))
        fi

    else
        echo "SKIP SECRET: $NAME not found in $ENV_FILE"
        ((SECRET_SKIPPED+=1))
    fi

done <<< "$SECRETS"

# ==========================================
# CHECK SINGLE-VARIABLE FILTER
# ==========================================

if [[ -n "$ONLY_NAME" ]]; then
    if ! grep -Fxq "$ONLY_NAME" <<< "$VARIABLES" &&
       ! grep -Fxq "$ONLY_NAME" <<< "$SECRETS"; then
        echo ""
        echo "WARNING: $ONLY_NAME does not exist in source variables or secrets."
    fi
fi

# ==========================================
# SUMMARY
# ==========================================

echo ""
echo "=========================================="
echo "MIGRATION SUMMARY"
echo "=========================================="

echo "Variables copied : $VAR_COPIED"
echo "Variables skipped: $VAR_SKIPPED"
echo "Variables failed : $VAR_FAILED"

echo "Secrets copied   : $SECRET_COPIED"
echo "Secrets skipped  : $SECRET_SKIPPED"
echo "Secrets failed   : $SECRET_FAILED"

echo "=========================================="
echo "Source repository was NOT modified."
echo "=========================================="

if (( VAR_FAILED > 0 || SECRET_FAILED > 0 )); then
    exit 1
fi
\n'}$NAME"
        else
            echo "FAILED SECRET: $NAME"
            ((SECRET_FAILED+=1))
        fi

    else
        echo "SKIP SECRET: $NAME not found in $ENV_FILE"
        ((SECRET_SKIPPED+=1))
    fi

done <<< "$SECRETS"

# ==========================================
# CHECK SINGLE-VARIABLE FILTER
# ==========================================

if [[ -n "$ONLY_NAME" ]]; then
    if ! grep -Fxq "$ONLY_NAME" <<< "$VARIABLES" &&
       ! grep -Fxq "$ONLY_NAME" <<< "$SECRETS"; then
        echo ""
        echo "WARNING: $ONLY_NAME does not exist in source variables or secrets."
    fi
fi

# ==========================================
# SUMMARY
# ==========================================

echo ""
echo "=========================================="
echo "MIGRATION SUMMARY"
echo "=========================================="

echo "Variables copied : $VAR_COPIED"
echo "Variables skipped: $VAR_SKIPPED"
echo "Variables failed : $VAR_FAILED"

echo "Secrets copied   : $SECRET_COPIED"
echo "Secrets skipped  : $SECRET_SKIPPED"
echo "Secrets failed   : $SECRET_FAILED"

echo "=========================================="
echo "Source repository was NOT modified."
echo "=========================================="

if (( VAR_FAILED > 0 || SECRET_FAILED > 0 )); then
    exit 1
fi
\n'}$NAME"
        else
            echo "FAILED VARIABLE: $NAME"
            ((VAR_FAILED+=1))
        fi

    else
        echo "SKIP VARIABLE: $NAME not found in $ENV_FILE"
        ((VAR_SKIPPED+=1))
    fi

done <<< "$VARIABLES"

# ==========================================
# MIGRATE SECRETS
# ==========================================

echo ""
echo "========== SECRETS =========="

while IFS= read -r NAME; do

    [[ -z "$NAME" ]] && continue

    # Optional single-variable filter
    if [[ -n "$ONLY_NAME" && "$NAME" != "$ONLY_NAME" ]]; then
        continue
    fi

    if VALUE=$(get_env_value "$NAME"); then

        if [[ -z "$VALUE" ]]; then
            echo "SKIP SECRET: $NAME has an empty value in $ENV_FILE"
            ((SECRET_SKIPPED+=1))
            continue
        fi

        echo "COPY SECRET: $NAME (length: ${#VALUE})"

        if printf '%s' "$VALUE" | gh secret set "$NAME" \
            -R "$TARGET_REPO" \
            -e "$GITHUB_ENVIRONMENT"; then

            ((SECRET_COPIED+=1))
        else
            echo "FAILED SECRET: $NAME"
            ((SECRET_FAILED+=1))
        fi

    else
        echo "SKIP SECRET: $NAME not found in $ENV_FILE"
        ((SECRET_SKIPPED+=1))
    fi

done <<< "$SECRETS"

# ==========================================
# CHECK SINGLE-VARIABLE FILTER
# ==========================================

if [[ -n "$ONLY_NAME" ]]; then
    if ! grep -Fxq "$ONLY_NAME" <<< "$VARIABLES" &&
       ! grep -Fxq "$ONLY_NAME" <<< "$SECRETS"; then
        echo ""
        echo "WARNING: $ONLY_NAME does not exist in source variables or secrets."
    fi
fi

# ==========================================
# SUMMARY
# ==========================================

echo ""
echo "=========================================="
echo "MIGRATION SUMMARY"
echo "=========================================="

echo "Variables copied : $VAR_COPIED"
echo "Variables skipped: $VAR_SKIPPED"
echo "Variables failed : $VAR_FAILED"

echo "Secrets copied   : $SECRET_COPIED"
echo "Secrets skipped  : $SECRET_SKIPPED"
echo "Secrets failed   : $SECRET_FAILED"

echo "=========================================="
echo "Source repository was NOT modified."
echo "=========================================="

if (( VAR_FAILED > 0 || SECRET_FAILED > 0 )); then
    exit 1
fi
\\n'}$NAME"
        else
            echo "FAILED SECRET: $NAME"
            ((SECRET_FAILED+=1))
        fi

    else
        echo "SKIP SECRET: $NAME not found in $ENV_FILE"
        ((SECRET_SKIPPED+=1))
    fi

done <<< "$SECRETS"

# ==========================================
# VERIFY TARGET NAMES
# ==========================================

echo ""
echo "========== TARGET VERIFICATION =========="

TARGET_VARIABLES=$(gh variable list \
    -R "$TARGET_REPO" \
    -e "$GITHUB_ENVIRONMENT" \
    --json name \
    --jq '.[].name')

TARGET_SECRETS=$(gh secret list \
    -R "$TARGET_REPO" \
    -e "$GITHUB_ENVIRONMENT" \
    --json name \
    --jq '.[].name')

while IFS= read -r NAME; do
    [[ -z "$NAME" ]] && continue

    if grep -Fxq -- "$NAME" <<< "$TARGET_VARIABLES"; then
        echo "VERIFIED VARIABLE: $NAME exists in target environment"
        ((VARIABLES_VERIFIED+=1))
    else
        echo "NOT VERIFIED VARIABLE: $NAME is missing from target environment"
        ((VARIABLES_UNVERIFIED+=1))
    fi
done <<< "$EXPECTED_VARIABLES"

while IFS= read -r NAME; do
    [[ -z "$NAME" ]] && continue

    if grep -Fxq -- "$NAME" <<< "$TARGET_SECRETS"; then
        echo "VERIFIED SECRET: $NAME exists in target environment"
        ((SECRETS_VERIFIED+=1))
    else
        echo "NOT VERIFIED SECRET: $NAME is missing from target environment"
        ((SECRETS_UNVERIFIED+=1))
    fi
done <<< "$EXPECTED_SECRETS"

# ==========================================
# CHECK SINGLE-VARIABLE FILTER
# ==========================================

if [[ -n "$ONLY_NAME" ]]; then
    if ! grep -Fxq "$ONLY_NAME" <<< "$VARIABLES" &&
       ! grep -Fxq "$ONLY_NAME" <<< "$SECRETS"; then
        echo ""
        echo "WARNING: $ONLY_NAME does not exist in source variables or secrets."
    fi
fi

# ==========================================
# SUMMARY
# ==========================================

echo ""
echo "=========================================="
echo "MIGRATION SUMMARY"
echo "=========================================="

echo "Variables copied : $VAR_COPIED"
echo "Variables skipped: $VAR_SKIPPED"
echo "Variables failed : $VAR_FAILED"

echo "Secrets copied   : $SECRET_COPIED"
echo "Secrets skipped  : $SECRET_SKIPPED"
echo "Secrets failed   : $SECRET_FAILED"

echo ""
echo "Target variables verified   : $VARIABLES_VERIFIED"
echo "Target variables unverified : $VARIABLES_UNVERIFIED"
echo "Target secrets verified     : $SECRETS_VERIFIED"
echo "Target secrets unverified   : $SECRETS_UNVERIFIED"

echo "=========================================="
echo "Source repository was NOT modified."
echo "Target verification checks names only; GitHub does not expose secret values."
echo "=========================================="

if (( VAR_FAILED > 0 || SECRET_FAILED > 0 || VARIABLES_UNVERIFIED > 0 || SECRETS_UNVERIFIED > 0 )); then
    exit 1
fi
\n'}$NAME"
        else
            echo "FAILED VARIABLE: $NAME"
            ((VAR_FAILED+=1))
        fi

    else
        echo "SKIP VARIABLE: $NAME not found in $ENV_FILE"
        ((VAR_SKIPPED+=1))
    fi

done <<< "$VARIABLES"

# ==========================================
# MIGRATE SECRETS
# ==========================================

echo ""
echo "========== SECRETS =========="

while IFS= read -r NAME; do

    [[ -z "$NAME" ]] && continue

    # Optional single-variable filter
    if [[ -n "$ONLY_NAME" && "$NAME" != "$ONLY_NAME" ]]; then
        continue
    fi

    if VALUE=$(get_env_value "$NAME"); then

        if [[ -z "$VALUE" ]]; then
            echo "SKIP SECRET: $NAME has an empty value in $ENV_FILE"
            ((SECRET_SKIPPED+=1))
            continue
        fi

        echo "COPY SECRET: $NAME (length: ${#VALUE})"

        if printf '%s' "$VALUE" | gh secret set "$NAME" \
            -R "$TARGET_REPO" \
            -e "$GITHUB_ENVIRONMENT"; then

            ((SECRET_COPIED+=1))
        else
            echo "FAILED SECRET: $NAME"
            ((SECRET_FAILED+=1))
        fi

    else
        echo "SKIP SECRET: $NAME not found in $ENV_FILE"
        ((SECRET_SKIPPED+=1))
    fi

done <<< "$SECRETS"

# ==========================================
# CHECK SINGLE-VARIABLE FILTER
# ==========================================

if [[ -n "$ONLY_NAME" ]]; then
    if ! grep -Fxq "$ONLY_NAME" <<< "$VARIABLES" &&
       ! grep -Fxq "$ONLY_NAME" <<< "$SECRETS"; then
        echo ""
        echo "WARNING: $ONLY_NAME does not exist in source variables or secrets."
    fi
fi

# ==========================================
# SUMMARY
# ==========================================

echo ""
echo "=========================================="
echo "MIGRATION SUMMARY"
echo "=========================================="

echo "Variables copied : $VAR_COPIED"
echo "Variables skipped: $VAR_SKIPPED"
echo "Variables failed : $VAR_FAILED"

echo "Secrets copied   : $SECRET_COPIED"
echo "Secrets skipped  : $SECRET_SKIPPED"
echo "Secrets failed   : $SECRET_FAILED"

echo "=========================================="
echo "Source repository was NOT modified."
echo "=========================================="

if (( VAR_FAILED > 0 || SECRET_FAILED > 0 )); then
    exit 1
fi
\n'}$NAME"
        else
            echo "FAILED SECRET: $NAME"
            ((SECRET_FAILED+=1))
        fi

    else
        echo "SKIP SECRET: $NAME not found in $ENV_FILE"
        ((SECRET_SKIPPED+=1))
    fi

done <<< "$SECRETS"

# ==========================================
# CHECK SINGLE-VARIABLE FILTER
# ==========================================

if [[ -n "$ONLY_NAME" ]]; then
    if ! grep -Fxq "$ONLY_NAME" <<< "$VARIABLES" &&
       ! grep -Fxq "$ONLY_NAME" <<< "$SECRETS"; then
        echo ""
        echo "WARNING: $ONLY_NAME does not exist in source variables or secrets."
    fi
fi

# ==========================================
# SUMMARY
# ==========================================

echo ""
echo "=========================================="
echo "MIGRATION SUMMARY"
echo "=========================================="

echo "Variables copied : $VAR_COPIED"
echo "Variables skipped: $VAR_SKIPPED"
echo "Variables failed : $VAR_FAILED"

echo "Secrets copied   : $SECRET_COPIED"
echo "Secrets skipped  : $SECRET_SKIPPED"
echo "Secrets failed   : $SECRET_FAILED"

echo "=========================================="
echo "Source repository was NOT modified."
echo "=========================================="

if (( VAR_FAILED > 0 || SECRET_FAILED > 0 )); then
    exit 1
fi
\n'}$NAME"
        else
            echo "FAILED VARIABLE: $NAME"
            ((VAR_FAILED+=1))
        fi

    else
        echo "SKIP VARIABLE: $NAME not found in $ENV_FILE"
        ((VAR_SKIPPED+=1))
    fi

done <<< "$VARIABLES"

# ==========================================
# MIGRATE SECRETS
# ==========================================

echo ""
echo "========== SECRETS =========="

while IFS= read -r NAME; do

    [[ -z "$NAME" ]] && continue

    # Optional single-variable filter
    if [[ -n "$ONLY_NAME" && "$NAME" != "$ONLY_NAME" ]]; then
        continue
    fi

    if VALUE=$(get_env_value "$NAME"); then

        if [[ -z "$VALUE" ]]; then
            echo "SKIP SECRET: $NAME has an empty value in $ENV_FILE"
            ((SECRET_SKIPPED+=1))
            continue
        fi

        echo "COPY SECRET: $NAME (length: ${#VALUE})"

        if printf '%s' "$VALUE" | gh secret set "$NAME" \
            -R "$TARGET_REPO" \
            -e "$GITHUB_ENVIRONMENT"; then

            ((SECRET_COPIED+=1))
        else
            echo "FAILED SECRET: $NAME"
            ((SECRET_FAILED+=1))
        fi

    else
        echo "SKIP SECRET: $NAME not found in $ENV_FILE"
        ((SECRET_SKIPPED+=1))
    fi

done <<< "$SECRETS"

# ==========================================
# CHECK SINGLE-VARIABLE FILTER
# ==========================================

if [[ -n "$ONLY_NAME" ]]; then
    if ! grep -Fxq "$ONLY_NAME" <<< "$VARIABLES" &&
       ! grep -Fxq "$ONLY_NAME" <<< "$SECRETS"; then
        echo ""
        echo "WARNING: $ONLY_NAME does not exist in source variables or secrets."
    fi
fi

# ==========================================
# SUMMARY
# ==========================================

echo ""
echo "=========================================="
echo "MIGRATION SUMMARY"
echo "=========================================="

echo "Variables copied : $VAR_COPIED"
echo "Variables skipped: $VAR_SKIPPED"
echo "Variables failed : $VAR_FAILED"

echo "Secrets copied   : $SECRET_COPIED"
echo "Secrets skipped  : $SECRET_SKIPPED"
echo "Secrets failed   : $SECRET_FAILED"

echo "=========================================="
echo "Source repository was NOT modified."
echo "=========================================="

if (( VAR_FAILED > 0 || SECRET_FAILED > 0 )); then
    exit 1
fi
\\n'}$NAME"
        else
            echo "FAILED VARIABLE: $NAME"
            ((VAR_FAILED+=1))
        fi

    else
        echo "SKIP VARIABLE: $NAME not found in $ENV_FILE"
        ((VAR_SKIPPED+=1))
    fi

done <<< "$VARIABLES"

# ==========================================
# MIGRATE SECRETS
# ==========================================

echo ""
echo "========== SECRETS =========="

while IFS= read -r NAME; do

    [[ -z "$NAME" ]] && continue

    # Optional single-variable filter
    if [[ -n "$ONLY_NAME" && "$NAME" != "$ONLY_NAME" ]]; then
        continue
    fi

    if VALUE=$(get_env_value "$NAME"); then

        if [[ -z "$VALUE" ]]; then
            echo "SKIP SECRET: $NAME has an empty value in $ENV_FILE"
            ((SECRET_SKIPPED+=1))
            continue
        fi

        echo "COPY SECRET: $NAME (length: ${#VALUE})"

        if printf '%s' "$VALUE" | gh secret set "$NAME" \
            -R "$TARGET_REPO" \
            -e "$GITHUB_ENVIRONMENT"; then

            ((SECRET_COPIED+=1))
            EXPECTED_SECRETS+="${EXPECTED_SECRETS:+        else
            echo "FAILED SECRET: $NAME"
            ((SECRET_FAILED+=1))
        fi

    else
        echo "SKIP SECRET: $NAME not found in $ENV_FILE"
        ((SECRET_SKIPPED+=1))
    fi

done <<< "$SECRETS"

# ==========================================
# VERIFY TARGET NAMES
# ==========================================

echo ""
echo "========== TARGET VERIFICATION =========="

TARGET_VARIABLES=$(gh variable list \
    -R "$TARGET_REPO" \
    -e "$GITHUB_ENVIRONMENT" \
    --json name \
    --jq '.[].name')

TARGET_SECRETS=$(gh secret list \
    -R "$TARGET_REPO" \
    -e "$GITHUB_ENVIRONMENT" \
    --json name \
    --jq '.[].name')

while IFS= read -r NAME; do
    [[ -z "$NAME" ]] && continue

    if grep -Fxq -- "$NAME" <<< "$TARGET_VARIABLES"; then
        echo "VERIFIED VARIABLE: $NAME exists in target environment"
        ((VARIABLES_VERIFIED+=1))
    else
        echo "NOT VERIFIED VARIABLE: $NAME is missing from target environment"
        ((VARIABLES_UNVERIFIED+=1))
    fi
done <<< "$EXPECTED_VARIABLES"

while IFS= read -r NAME; do
    [[ -z "$NAME" ]] && continue

    if grep -Fxq -- "$NAME" <<< "$TARGET_SECRETS"; then
        echo "VERIFIED SECRET: $NAME exists in target environment"
        ((SECRETS_VERIFIED+=1))
    else
        echo "NOT VERIFIED SECRET: $NAME is missing from target environment"
        ((SECRETS_UNVERIFIED+=1))
    fi
done <<< "$EXPECTED_SECRETS"

# ==========================================
# CHECK SINGLE-VARIABLE FILTER
# ==========================================

if [[ -n "$ONLY_NAME" ]]; then
    if ! grep -Fxq "$ONLY_NAME" <<< "$VARIABLES" &&
       ! grep -Fxq "$ONLY_NAME" <<< "$SECRETS"; then
        echo ""
        echo "WARNING: $ONLY_NAME does not exist in source variables or secrets."
    fi
fi

# ==========================================
# SUMMARY
# ==========================================

echo ""
echo "=========================================="
echo "MIGRATION SUMMARY"
echo "=========================================="

echo "Variables copied : $VAR_COPIED"
echo "Variables skipped: $VAR_SKIPPED"
echo "Variables failed : $VAR_FAILED"

echo "Secrets copied   : $SECRET_COPIED"
echo "Secrets skipped  : $SECRET_SKIPPED"
echo "Secrets failed   : $SECRET_FAILED"

echo ""
echo "Target variables verified   : $VARIABLES_VERIFIED"
echo "Target variables unverified : $VARIABLES_UNVERIFIED"
echo "Target secrets verified     : $SECRETS_VERIFIED"
echo "Target secrets unverified   : $SECRETS_UNVERIFIED"

echo "=========================================="
echo "Source repository was NOT modified."
echo "Target verification checks names only; GitHub does not expose secret values."
echo "=========================================="

if (( VAR_FAILED > 0 || SECRET_FAILED > 0 || VARIABLES_UNVERIFIED > 0 || SECRETS_UNVERIFIED > 0 )); then
    exit 1
fi
\n'}$NAME"
        else
            echo "FAILED VARIABLE: $NAME"
            ((VAR_FAILED+=1))
        fi

    else
        echo "SKIP VARIABLE: $NAME not found in $ENV_FILE"
        ((VAR_SKIPPED+=1))
    fi

done <<< "$VARIABLES"

# ==========================================
# MIGRATE SECRETS
# ==========================================

echo ""
echo "========== SECRETS =========="

while IFS= read -r NAME; do

    [[ -z "$NAME" ]] && continue

    # Optional single-variable filter
    if [[ -n "$ONLY_NAME" && "$NAME" != "$ONLY_NAME" ]]; then
        continue
    fi

    if VALUE=$(get_env_value "$NAME"); then

        if [[ -z "$VALUE" ]]; then
            echo "SKIP SECRET: $NAME has an empty value in $ENV_FILE"
            ((SECRET_SKIPPED+=1))
            continue
        fi

        echo "COPY SECRET: $NAME (length: ${#VALUE})"

        if printf '%s' "$VALUE" | gh secret set "$NAME" \
            -R "$TARGET_REPO" \
            -e "$GITHUB_ENVIRONMENT"; then

            ((SECRET_COPIED+=1))
        else
            echo "FAILED SECRET: $NAME"
            ((SECRET_FAILED+=1))
        fi

    else
        echo "SKIP SECRET: $NAME not found in $ENV_FILE"
        ((SECRET_SKIPPED+=1))
    fi

done <<< "$SECRETS"

# ==========================================
# CHECK SINGLE-VARIABLE FILTER
# ==========================================

if [[ -n "$ONLY_NAME" ]]; then
    if ! grep -Fxq "$ONLY_NAME" <<< "$VARIABLES" &&
       ! grep -Fxq "$ONLY_NAME" <<< "$SECRETS"; then
        echo ""
        echo "WARNING: $ONLY_NAME does not exist in source variables or secrets."
    fi
fi

# ==========================================
# SUMMARY
# ==========================================

echo ""
echo "=========================================="
echo "MIGRATION SUMMARY"
echo "=========================================="

echo "Variables copied : $VAR_COPIED"
echo "Variables skipped: $VAR_SKIPPED"
echo "Variables failed : $VAR_FAILED"

echo "Secrets copied   : $SECRET_COPIED"
echo "Secrets skipped  : $SECRET_SKIPPED"
echo "Secrets failed   : $SECRET_FAILED"

echo "=========================================="
echo "Source repository was NOT modified."
echo "=========================================="

if (( VAR_FAILED > 0 || SECRET_FAILED > 0 )); then
    exit 1
fi
\n'}$NAME"
        else
            echo "FAILED SECRET: $NAME"
            ((SECRET_FAILED+=1))
        fi

    else
        echo "SKIP SECRET: $NAME not found in $ENV_FILE"
        ((SECRET_SKIPPED+=1))
    fi

done <<< "$SECRETS"

# ==========================================
# CHECK SINGLE-VARIABLE FILTER
# ==========================================

if [[ -n "$ONLY_NAME" ]]; then
    if ! grep -Fxq "$ONLY_NAME" <<< "$VARIABLES" &&
       ! grep -Fxq "$ONLY_NAME" <<< "$SECRETS"; then
        echo ""
        echo "WARNING: $ONLY_NAME does not exist in source variables or secrets."
    fi
fi

# ==========================================
# SUMMARY
# ==========================================

echo ""
echo "=========================================="
echo "MIGRATION SUMMARY"
echo "=========================================="

echo "Variables copied : $VAR_COPIED"
echo "Variables skipped: $VAR_SKIPPED"
echo "Variables failed : $VAR_FAILED"

echo "Secrets copied   : $SECRET_COPIED"
echo "Secrets skipped  : $SECRET_SKIPPED"
echo "Secrets failed   : $SECRET_FAILED"

echo "=========================================="
echo "Source repository was NOT modified."
echo "=========================================="

if (( VAR_FAILED > 0 || SECRET_FAILED > 0 )); then
    exit 1
fi
\n'}$NAME"
        else
            echo "FAILED VARIABLE: $NAME"
            ((VAR_FAILED+=1))
        fi

    else
        echo "SKIP VARIABLE: $NAME not found in $ENV_FILE"
        ((VAR_SKIPPED+=1))
    fi

done <<< "$VARIABLES"

# ==========================================
# MIGRATE SECRETS
# ==========================================

echo ""
echo "========== SECRETS =========="

while IFS= read -r NAME; do

    [[ -z "$NAME" ]] && continue

    # Optional single-variable filter
    if [[ -n "$ONLY_NAME" && "$NAME" != "$ONLY_NAME" ]]; then
        continue
    fi

    if VALUE=$(get_env_value "$NAME"); then

        if [[ -z "$VALUE" ]]; then
            echo "SKIP SECRET: $NAME has an empty value in $ENV_FILE"
            ((SECRET_SKIPPED+=1))
            continue
        fi

        echo "COPY SECRET: $NAME (length: ${#VALUE})"

        if printf '%s' "$VALUE" | gh secret set "$NAME" \
            -R "$TARGET_REPO" \
            -e "$GITHUB_ENVIRONMENT"; then

            ((SECRET_COPIED+=1))
        else
            echo "FAILED SECRET: $NAME"
            ((SECRET_FAILED+=1))
        fi

    else
        echo "SKIP SECRET: $NAME not found in $ENV_FILE"
        ((SECRET_SKIPPED+=1))
    fi

done <<< "$SECRETS"

# ==========================================
# CHECK SINGLE-VARIABLE FILTER
# ==========================================

if [[ -n "$ONLY_NAME" ]]; then
    if ! grep -Fxq "$ONLY_NAME" <<< "$VARIABLES" &&
       ! grep -Fxq "$ONLY_NAME" <<< "$SECRETS"; then
        echo ""
        echo "WARNING: $ONLY_NAME does not exist in source variables or secrets."
    fi
fi

# ==========================================
# SUMMARY
# ==========================================

echo ""
echo "=========================================="
echo "MIGRATION SUMMARY"
echo "=========================================="

echo "Variables copied : $VAR_COPIED"
echo "Variables skipped: $VAR_SKIPPED"
echo "Variables failed : $VAR_FAILED"

echo "Secrets copied   : $SECRET_COPIED"
echo "Secrets skipped  : $SECRET_SKIPPED"
echo "Secrets failed   : $SECRET_FAILED"

echo "=========================================="
echo "Source repository was NOT modified."
echo "=========================================="

if (( VAR_FAILED > 0 || SECRET_FAILED > 0 )); then
    exit 1
fi
