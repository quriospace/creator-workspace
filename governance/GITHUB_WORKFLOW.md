# GitHub Actions operations

GitHub Actions is a thin execution adapter for the platform CLI. It chooses the source revision and GitHub Environment, checks out that exact revision, installs the declared npm workspace dependency graph, exposes environment values only to the command execution step, and invokes `cw`. Command parsing, application discovery, validation, operation sequencing, deployment, migration and result generation belong to the CLI and its packages.

## Workflow inventory and triggers

| Workflow | Trigger | Responsibility |
| --- | --- | --- |
| `.github/workflows/cw-command.yml` | PR issue comments beginning with `cw ` or `/cw `; explicit manual `workflow_dispatch` | Check out the exact requested revision, select Development or Production, install workspace dependencies and invoke the requested CLI command. |

There are no automatic package-validation workflows and no `pull_request` or `push` validation triggers. A PR commit or push to `main` does not automatically run package checks. Authors choose which command and validation group to run.

No separate deploy, migration or package-validation workflow is maintained. Those operations are invoked as ordinary `cw` commands.

## Command examples

PR comments accept a single-line command beginning with `cw ` or `/cw `:

```text
cw validate packages --group must
cw validate packages --group browser
cw validate packages --group all
cw validate packages --scope changed --base <base-sha> --head <head-sha>
cw test --app idea-garden
cw build --app idea-garden
cw deploy --app idea-garden --profile preview
cw workflow deploy --app idea-garden --profile preview
cw workflow migrate plan --app idea-garden --profile preview
```

Manual dispatch accepts the same command text from **Actions → Run cw command → Run workflow**. It runs only the requested command; it does not add an implicit validation stage.

See the complete [CLI reference](../docs/CLI.md) for all command combinations and options.

## Revision and environment selection

| Invocation | Checkout | GitHub Environment |
| --- | --- | --- |
| PR comment | Exact PR head repository and SHA | Development |
| Manual dispatch from a non-main branch | Exact dispatched branch SHA | Development |
| Manual dispatch from `main` | Exact dispatched main SHA | Production |

Production is available only from `main`. Development is used for PR revisions and direct runs from other branches. The Production GitHub Environment's configured approval/reviewer settings remain effective; no additional workflow-specific confirmation or validation gate is added.

PR comment commands are restricted to comments by repository owners, members or collaborators and to PRs whose head branch is in this repository. Fork PRs and untrusted commenters are rejected before checkout or secret exposure. The workflow does not require package validation to pass before invoking a requested command; validation remains author-selected.

Every PR command must publish its result as a PR conversation comment. The job token declares both `issues: write` and `pull-requests: write`; the latter is required for the PR conversation comment API. Failure to create that comment fails the workflow run; the Actions summary is diagnostic output and is not a substitute for the required PR response. If a PR head changes while a command is running, the workflow reports the starting SHA and whether the current PR head differs. It does not fail, cancel or retry solely because the head changed.

## Dependency installation and secrets

The workflow installs the npm workspace dependency graph once, from the repository root, before preparing or executing the command. It does not run application-specific postinstall bootstraps, recursively install local packages or install provider dependencies during operations.

The workflow selects the GitHub Environment and passes its configured variables and secrets to the CLI execution step without parsing command types or deciding which provider credentials a command needs. The CLI and operation packages own credential use and subprocess isolation: package validation, repository tests, application builds and local tests run child processes with allowlisted environments; live-test modules run with a sanitized process environment. Deployment and migration providers receive the credentials required by their declared operations. Development and Production should point to separate resources and use separate least-privilege credentials.

| Setting | Purpose |
| --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account identifier (variable). |
| `CLOUDFLARE_API_TOKEN` | Scoped deployment token (secret). |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | App/provider configuration (variables). |
| `SUPABASE_SERVICE_ROLE_KEY`, `DATA_DATABASE_URL` | Runtime/migration credentials (secrets). |
| `TURNSTILE_SITE_KEY` | Public Turnstile site key (variable). |
| `TURNSTILE_SECRET_KEY`, `TURNSTILE_SESSION_SECRET` | Turnstile credentials (secrets). |
| `IDENTITY_HUB_URL`, `IDENTITY_HUB_HOST`, `IDENTITY_COOKIE_DOMAIN`, `IDENTITY_ALLOWED_APP_ORIGINS` | Identity Hub configuration (variables). |
| `IDENTITY_COOKIE_SECRET` | Identity cookie signing secret (secret). |

The Preview and Production Identity Hub cookie names remain distinct while sharing the configured parent cookie domain. Application manifests do not contain credentials.

## Local workspace shortcuts

The root shortcuts are local developer conveniences, not GitHub workflow or platform responsibilities:

```sh
npm run validate:workspace
npm run deploy:idea-garden -- --env-file .env.preview
npm run deploy:identity-hub -- --env-file .env.preview
```

`validate:workspace` runs the root `test:workspace` suite and then validates every package. Each application shortcut runs only that app's canonical Preview `prepare -> deploy -> live verify` workflow. They assume dependencies are already installed, never run migrations, and refuse Production.

Each script writes its own summary and stdout/stderr logs under `<CW_OUTPUT_DIR>/workspace-runs/`. It inspects the observability run folders created during that invocation and prints exact references to each run manifest, event stream, command result and per-operation logs/results. On failure it stops and points to the summary and logs to share for diagnosis. `CW_OUTPUT_DIR` defaults to `.output` and is included in `.env.sample`.

These scripts perform real Preview deployments; they are not mock tests and do not test GitHub comment authorization or result-comment behavior.

## Runner

The workflow uses repository variable `PREFERRED_RUNNER` when set, otherwise `ubuntu-latest`. Self-hosted runners must be isolated and clean between jobs.
