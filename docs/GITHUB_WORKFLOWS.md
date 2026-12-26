# GitHub command workflows

## Ownership

- A standalone workspace owns its trigger workflow, GitHub Environments, environment protection rules and deployment settings.
- Creator Workspace owns the reusable workflow and its composite actions.
- The reusable workflow executes in the caller's workflow run and uses the caller repository's selected Environment.

## Trusted workflow revisions

For PR-comment commands, GitHub starts the `issue_comment` workflow from the repository's default branch. In Creator Workspace, that trigger calls the reusable workflow from the same trusted default-branch revision. The reusable workflow loads its composite actions from Creator Workspace's `main` branch. The PR head is checked out separately as application/platform source and is never used as the workflow or action definition revision.

Manual dispatch is restricted to `main`. This prevents selecting a PR branch whose modified workflow could redirect credentials or execute altered orchestration. Standalone callers use the reusable workflow from `quriospace/creator-workspace/.github/workflows/run-cw-command.yml@main`.

The reusable workflow invokes composite actions from Creator Workspace's `main` branch. Protect `main` with required review and restrict direct pushes/force pushes. Composite actions are not a security boundary; their source revision must be trusted.

GitHub downloads workflow/action definitions directly; the workflow does not check out Creator Workspace a second time to run orchestration scripts.

The runner checks out the caller at the exact resolved PR head SHA, then checks out the pinned workspace graph beneath `workspaces/`. That graph includes Creator Workspace because its CLI and platform packages are runtime dependencies. It is distinct from loading reusable workflow and composite action definitions.

## Credential handling

The caller's `GITHUB_TOKEN` is granted only `contents: read`, `pull-requests: read` and `issues: write` permissions.

- The resolve action receives the token for PR metadata lookup only.
- The publish action receives the token for PR metadata recheck and issue-comment creation only.
- The caller checkout uses the token internally, with `persist-credentials: false`.
- Public workspace clones do not use a token.
- `npm ci/install` uses `--ignore-scripts` so PR-controlled package lifecycle scripts do not run during dependency installation.
- CLI preparation, diagnostics and PR-controlled command execution are shell steps and are not given the GitHub token in their environment.
- The GitHub token is not put in job-wide environment variables, CLI arguments or package-script environments.
- Deployment credentials are intentionally passed to the requested command execution step after Environment approval. PR-controlled code can access those deployment credentials; the Environment approval is the credential-release boundary, not a code sandbox.

GitHub makes the `github.token` context available to actions in a job, so every action used in token-bearing jobs must be a trusted, reviewed action revision. Do not add untrusted third-party actions or PR-sourced action paths to this workflow.

## Private repository transition

When Creator Workspace and standalone workspaces become private:

1. Allow the standalone caller repository under Creator Workspace → Settings → Actions → General → Access.
2. Ensure the organization Actions policy permits reusable workflows/actions from the selected repositories.
3. Add a narrowly scoped private-repository checkout credential for the trusted workspace-checkout action. Prefer a GitHub App installation token with read-only Contents permission, installed only on required workspace repositories.
4. Keep the credential scoped to the checkout action; do not pass it to CLI or PR-controlled execution.

Reusable-workflow access and private Git checkout access are separate permissions.
