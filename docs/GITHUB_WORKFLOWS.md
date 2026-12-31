# GitHub command workflows

## Ownership and execution model

There is one supported command workflow and one command runner:

- The CLI owns Creator Workspace command parsing and the platform command lifecycle.
- Platform capabilities own their domain logic. In particular, platform-validation owns validation discovery, selection, planning, check execution and aggregate outcomes.
- Platform-observability owns command events, structured results, logs, run manifests, artifacts and diagnostics verification.
- The GitHub workflow owns event authorization, exact source checkout, workspace preparation, credential boundaries, artifact upload and PR publication.

The `.github/workflows/run-command.yml` workflow is the single entry point for `issue_comment`, `workflow_dispatch` and reusable `workflow_call`. It resolves both supported command forms (`cw ...` and `npm run <declared-script>`) through one resolver. Both command families use the same `.github/actions/run-command` composite action and the same report contract.

The workflow retains separate CW and npm execution jobs because they have different credential boundaries. The CW job attaches the Development or Production GitHub Environment and receives only the explicitly mapped deployment settings and secrets. The npm job has no Environment and receives no deployment credentials. This is a security boundary, not a second command runner.

The legacy `run-cw-command.yml` and `run-npm-command.yml` reusable workflow names are thin compatibility aliases. They delegate to `run-command.yml`; they do not own execution, reporting or publishing.

## Trusted workflow revisions and authorization

For PR-comment commands, GitHub loads the workflow and composite actions from the repository's default branch. The resolver checks that the commenter is an owner, member or collaborator and that the PR head repository is the same repository. It then resolves the exact PR head SHA. The caller source is checked out separately with `persist-credentials: false` and transferred to the execution job as an artifact. PR source is never used as workflow or action definitions.

Manual dispatch is restricted to `main`. Reusable-workflow callers must grant the minimum permissions required by the resolver. If a reusable caller wants this workflow to publish a PR comment itself, it must explicitly set `publish-pr: true` and grant `pull-requests: write`; otherwise the caller owns its publisher job.

The entry point defaults to `permissions: {}`. The resolver has `contents: read` and `pull-requests: read`. Execution jobs have `permissions: {}`. The publisher has only `pull-requests: write`. Do not use `secrets: inherit`.

## Workspace preparation and credential boundaries

The resolver job checks out the exact resolved caller SHA and transfers source without its `.git` directory. The execution job downloads the source, then uses the trusted `prepare-workspaces` action. That action bootstraps Creator Workspace at the conventional `workspaces/creator-workspace` path and invokes `cw workspaces prepare`. The platform workspaces package owns manifest interpretation, graph traversal, path/source validation, remote Git cloning, pinned revision verification and independent dependency installation. The adapter does not interpret registrations or clone registered workspaces.

The CW execution job selects Development for PR comments and Production for manual dispatch. It maps repository/environment variables and deployment secrets explicitly into the command step. The CLI lifecycle passes preparation and diagnostics subprocesses an explicit allowlist of process/runtime variables; environment-file values, workflow secrets and command result paths are not inherited by those subprocesses. Only the operational execution subprocess receives the loaded command environment. PR-controlled code can access execution credentials after Environment protection is satisfied; Environment approval is the credential-release boundary, not a code sandbox.

The npm execution job uses the same workspace preparation but has no GitHub Environment, GitHub token permissions or deployment secrets. The shared runner verifies the requested script name against the caller root `package.json` before invoking `npm run <name>` with an argument array and no shell. This constrains the workflow interface; it does not make caller-controlled scripts safe to run with credentials.

## Canonical output and reporting

Both command families upload the same `.output/` directory as `command-output-<run-id>-<attempt>` with a 14-day retention period. For Creator Workspace commands this includes the platform-observability run: manifest, event streams, command result, logs, operation/check records and explicit artifacts. Root npm validation retains its repository-level runner summary under `.output/workspace-runs/` and the detailed platform validation result under `.output/runs/`.

The shared report generator consumes the command result and lifecycle outcomes. It does not independently reconstruct validation or operation state. The PR comment and workflow summary contain a concise result and a link to the complete output artifact. Validation reports include inventory and outcome counts when the structured result provides them. Diagnostic verification and artifact retention are reported separately from command execution success.

A command's local and GitHub result files are produced by the same command path. GitHub only packages and links the resulting output; it does not create a second validation result.

## Private repository transition

When Creator Workspace and standalone workspaces become private:

1. Allow the standalone caller repository under Creator Workspace → Settings → Actions → General → Access.
2. Ensure the organization Actions policy permits reusable workflows/actions from the selected repositories.
3. Add a narrowly scoped private-repository checkout credential for the trusted source-checkout step. Prefer a GitHub App installation token with read-only Contents permission, installed only on required workspace repositories.
4. Keep that credential in the resolver job and out of the execution jobs. If the registered workspace graph also becomes private, move authenticated workspace checkout into a trusted job or use a separate narrowly scoped checkout design; do not pass its credential to PR-controlled execution.

Reusable-workflow access and private Git checkout access are separate permissions.

## Naming conventions

Workflow-call inputs and composite-action inputs/outputs use kebab-case (for example, `pr-number` and `comment-author-association`). GitHub step/job output references with hyphens use bracket notation. Values mapped into process environments use `UPPER_SNAKE_CASE`; JavaScript implementation variables use camelCase. Keep these as explicit boundary conversions.
