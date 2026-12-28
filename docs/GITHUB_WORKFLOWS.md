# GitHub command workflows

## Ownership

- A standalone workspace owns its trigger workflow, GitHub Environments, environment protection rules and deployment settings.
- Creator Workspace owns the reusable command workflows and composite actions. The caller owns any event-specific publisher job that needs to write a PR comment.
- The reusable workflow executes in the caller's workflow run and uses the caller repository's selected Environment.

## Trusted workflow revisions

For PR-comment commands, GitHub starts the `issue_comment` workflow from the repository's default branch. The single `run-command.yml` entry point handles both `issue_comment` and `workflow_dispatch`, routing `cw ...` to `run-cw-command.yml` and `npm run ...` to `run-npm-command.yml`. The reusable workflow and its composite actions therefore always load from trusted `main`, not from the caller's PR revision. Changes to workflow/action definitions in a Creator Workspace PR take effect only after they are merged to `main`. The PR head is checked out separately as runtime source and is never used as the workflow or action definition revision.

Manual dispatch is restricted to `main`. Standalone callers may use either reusable workflow at `@main`; callers that want PR comments must add a publisher job with `pull-requests: write` in their own trigger workflow. The `cw` reusable workflow declares its six deployment credentials as named `workflow_call.secrets` inputs: `CLOUDFLARE_API_TOKEN`, `IDENTITY_COOKIE_SECRET`, `TURNSTILE_SECRET_KEY`, `TURNSTILE_SESSION_SECRET`, `SUPABASE_SERVICE_ROLE_KEY` and `DATA_DATABASE_URL`. Every caller job that invokes `run-cw-command.yml` must pass these secrets explicitly by name using `secrets:`; do not use `secrets: inherit`, because inheritance is not supported across all repository ownership boundaries. Keep these values in the caller's selected GitHub Environment. The reusable workflow selects Development/Production on its execution job and resolves `vars.*` directly from that Environment, so callers do not need to pass or redeclare repository variables. The npm reusable workflow does not receive secrets because its execution path does not require them. Protect `main` with required review and restrict direct pushes/force pushes.

GitHub downloads workflow/action definitions directly; the workflow does not check out Creator Workspace a second time to run orchestration scripts. The preparation action bootstraps the platform CLI at the conventional `workspaces/creator-workspace` path, then invokes `cw workspaces prepare`. The dedicated `@creator-workspace/platform-workspaces` package owns manifest interpretation, graph traversal, path/source validation, remote Git cloning, final graph verification and independent dependency installation. The adapter does not interpret registrations or clone registered workspaces. Composite actions are packaging, not isolation; their source revision must be trusted.

## Job and credential boundaries

The reusable command workflows each contain two jobs, with publishing kept in the event entry point:

1. **Resolve** — has `contents: read` and `pull-requests: read`. The trusted resolver validates the commenter for PR-comment events and resolves the exact caller revision. The caller source is checked out with `persist-credentials: false` and transferred as a short-lived workflow artifact. The generated token is not persisted in the checkout. Manual dispatch uses the same resolver with the dispatched `main` revision.
2. **Execute** — has `permissions: {}`. It receives the caller source artifact. The trusted preparation action validates and bootstraps the Creator Workspace runtime at the conventional path, installs its dependencies with lifecycle scripts disabled, then invokes `cw workspaces prepare`. The platform workspaces package validates every path ancestor, rejects symlinks, creates missing parent segments individually, clones registered public remotes, fetches/verifies pinned revisions and installs each workspace independently with lifecycle scripts disabled. The adapter does not clone registered workspaces. The job has no GitHub token scopes; therefore the `github.token` context available to actions in this job is non-authorized. No GitHub token or private checkout credential is passed to PR-controlled code. Remote workspace dependencies are cloned anonymously from their declared repository and revision.

The entry point defaults to `permissions: {}`. Command-call jobs receive `contents: read` and `pull-requests: read` for the resolver. Separate PR-comment publisher jobs receive only `pull-requests: write`; they download the report artifact and use the trusted publisher to recheck PR metadata and post the comment. Manual-dispatch jobs receive `contents: read` and `pull-requests: read` for the shared resolver, but no write permission; no publisher job runs for manual dispatch. The reusable workflows also default to `permissions: {}` and opt into their minimum job permissions. The `run-cw-command.yml` execution job runs only the requested CLI command; it does not inject repository-root tests. The separate `run-npm-command.yml` has no GitHub Environment and uses `permissions: {}` in its execution job. It invokes the same trusted workspace-preparation action as the `cw` workflow before running the requested npm script. That action bootstraps Creator Workspace itself (including its own runtime dependency installation) so the CLI can start; the platform workspaces package then handles registered workspace Git operations and independent dependency installation. The npm runner only verifies the requested name against the caller's root `package.json` `scripts` map and invokes `npm run <name>` using an argument array and no shell. The public command is normalized to a name only after validating the exact `npm run <name>` prefix. This interface restriction does not make caller-controlled scripts safe to run with secrets.

The CW reusable workflow explicitly maps each required GitHub repository variable into the command execution step's `env` block. The platform CLI has no GitHub-specific configuration or transport format and reads only `.env` and its process environment. Explicit step-level values, including secrets and event-derived settings, are passed directly to the command. Application-specific runtime identity such as `APP_ID` is derived by the deployment provider from the validated application manifest, not configured as a GitHub variable.

The Development/Production Environment is attached only to the `cw` execution job, never to npm command execution. The npm execution job prepares the caller's registered workspace graph before running the declared npm script. Workspace preparation installs each workspace with `npm ci` when its lockfile exists and falls back to `npm install` only when no lockfile is present, so local `file:` dependencies and committed lockfiles use the same sibling-workspace layout. Deployment credentials are explicitly mapped only to the command execution step after Environment protection is satisfied. PR-controlled code can access those deployment credentials; Environment approval is the credential-release boundary, not a code sandbox.

All actions in token-bearing jobs must remain trusted and reviewed. Do not add untrusted third-party actions or PR-sourced action paths to the resolver or publisher jobs.

## Source and artifact handling

The resolver job checks out the exact resolved caller SHA and transfers the source without its `.git` directory. The execution job consumes that artifact as untrusted source, not as workflow/action definitions. The diagnostics output artifact and command report are transferred separately; only the publisher job can use the GitHub write token.

The Creator Workspace checkout beneath `workspaces/` follows `main` and remains a runtime dependency for its CLI and platform packages. The GitHub action performs only this initial bootstrap; the platform workspaces package then owns all registered workspace Git operations and dependency installation. This is separate from loading reusable workflow and composite-action definitions. Remote workspace registrations may also pin a full 40-character commit SHA. The platform workspaces package explicitly fetches that SHA from the declared repository, checks it out detached, and verifies that `HEAD` matches the requested SHA. This supports commits reachable from non-default branches without accepting mutable branch names as pinned revisions.

## Private repository transition

When Creator Workspace and standalone workspaces become private:

1. Allow the standalone caller repository under Creator Workspace → Settings → Actions → General → Access.
2. Ensure the organization Actions policy permits reusable workflows/actions from the selected repositories.
3. Add a narrowly scoped private-repository checkout credential for the trusted source-checkout step. Prefer a GitHub App installation token with read-only Contents permission, installed only on required workspace repositories.
4. Keep that credential in the resolver job and out of the execution job. If the platform workspace graph also becomes private, move authenticated workspace checkout into a trusted job or use a separate narrowly scoped checkout design; do not pass its credential to PR-controlled execution.

Reusable-workflow access and private Git checkout access are separate permissions.

## Naming conventions

Workflow-call inputs and composite-action inputs/outputs use kebab-case consistently (for example, `pr-number` and `comment-author-association`). GitHub step/job output references with hyphens use bracket notation. Values mapped into process environments use `UPPER_SNAKE_CASE`; JavaScript implementation variables use camelCase. Keep these as explicit boundary conversions rather than mixing naming styles within an interface.

## Separate npm command execution

The trigger interface uses one `command` input for both command families: `cw ...` or `npm run <name>`. Only those exact prefixes are accepted; slash-prefixed aliases and the shorter `npm <name>` form are not supported. The npm runner accepts one command name, not arbitrary npm arguments. The trusted runner verifies that name against the checked-out root `package.json` `scripts` map, then invokes `npm run <name>` using an argument array and no shell. The reusable workflow prepares the registered workspace graph before invoking the runner; the preparation action owns dependency installation and lockfile selection. Its execution job has no GitHub token permissions, GitHub Environment or deployment credentials. The named npm operation remains caller-controlled code; checking the command name constrains the workflow interface, not the code's behavior.

## Command report creation

Both execution workflows call the same `.github/actions/create-report` composite action. Its `report-type` input selects the corresponding JavaScript implementation: the CW path interprets preparation, execution, diagnostics verification, operation-result and artifact-retention outcomes; the npm path reads and validates the report produced by the npm runner. Shared code validates the report contract and adds revision/workflow metadata. The action keeps these paths in separate JavaScript files without introducing a second composite-action interface. The unified `.github/workflows/run-command.yml` entry point owns the PR-comment publisher jobs. Those jobs download the report artifact and call `.github/actions/publish-report` to render it to the workflow summary and PR conversation. Manual-dispatch runs do not start a publisher job.
