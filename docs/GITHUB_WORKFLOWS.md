# GitHub command workflows

## Ownership

- A standalone workspace owns its trigger workflow, GitHub Environments, environment protection rules and deployment settings.
- Creator Workspace owns the reusable workflow and its composite actions.
- The reusable workflow executes in the caller's workflow run and uses the caller repository's selected Environment.

## Reusable workflow and composite actions

The caller invokes `.github/workflows/run-cw-command.yml` from Creator Workspace at an immutable commit SHA. The reusable workflow invokes the platform's composite actions using the maintained `actions/v1` action ref. GitHub downloads these workflow/action definitions directly; the workflow does not check out Creator Workspace a second time to run orchestration scripts.

The runner checks out the caller at the exact resolved PR head SHA, then checks out the pinned workspace graph beneath `workspaces/`. That graph includes Creator Workspace because its CLI and platform packages are runtime dependencies. It is distinct from loading reusable workflow and composite action definitions.

## Credential handling

The caller's `GITHUB_TOKEN` is granted only `contents: read`, `pull-requests: read` and `issues: write` permissions.

- The resolve action receives the token for the PR metadata lookup only.
- The publish action receives the token for PR metadata recheck and issue-comment creation only.
- The caller checkout uses the token internally, with `persist-credentials: false`.
- Public workspace clones do not use a token.
- `npm ci/install` uses `--ignore-scripts` so PR-controlled package lifecycle scripts do not run during dependency installation.
- The platform CLI's prepare, diagnostics and command execution steps do not receive either GitHub token.
- Deployment credentials are passed only to the requested command execution step, after Environment approval.

Do not add either GitHub token to job-level environment variables, CLI environments, package scripts or operation subprocess environments.

## Private repository transition

When Creator Workspace and standalone workspaces become private:

1. Allow the standalone caller repository under Creator Workspace → Settings → Actions → General → Access.
2. Ensure the organization Actions policy permits reusable workflows/actions from the selected repositories.
3. Add a narrowly scoped private-repository checkout credential for the trusted workspace-checkout action. Prefer a GitHub App installation token with read-only Contents permission, installed only on required workspace repositories.
4. Keep the credential scoped to the checkout action; do not pass it to CLI or PR-controlled execution.

Reusable-workflow access and private Git checkout access are separate permissions.
