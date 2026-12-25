# GitHub Actions operations

GitHub Actions is a thin execution adapter for the platform CLI. It chooses the source revision and GitHub Environment, checks out that exact revision, installs the declared npm workspace dependency graph, exposes environment values only to the command execution step, and invokes `cw`. Command parsing, application discovery, validation, operation sequencing, deployment, migration and result generation belong to the CLI and its packages.

## Workflow inventory and triggers

| Workflow | Trigger | Responsibility |
| --- | --- | --- |
| `.github/workflows/cw-command.yml` | PR issue comments beginning with `cw ` or `/cw `; explicit manual `workflow_dispatch`; reusable `workflow_call` | Run an explicitly requested command from the monorepo or a caller app repository using the same workspace and CLI path. |

There are no automatic package-validation workflows and no `pull_request` or `push` validation triggers. A PR commit or push to `main` does not automatically run package checks. Authors choose which command and validation group to run. An explicit `cw validate packages` command validates package declarations and selected package checks; `--group all` adds every declared group. It does not run root tests. Run `npm test` for root integration tests or `npm run validate` for root tests followed by required package validation. Other `cw` commands execute only the requested operation.

No separate deploy, migration or package-validation workflow is maintained. Those operations are invoked as ordinary `cw` commands.

## Command examples

PR comments accept a single-line command beginning with `cw ` or `/cw `:

```text
cw validate packages
cw validate packages --group browser
cw validate packages --group all
cw test --app idea-garden
cw build --app idea-garden
cw deploy --app idea-garden --profile preview
cw workflow deploy --app idea-garden --profile preview
cw workflow migrate plan --app idea-garden --profile preview
```

Manual dispatch accepts the same command text from **Actions → Run cw command → Run workflow**. It runs only the requested command; it does not add an implicit validation stage.

## Independent application repositories

An app repository calls this workflow through `workflow_call`. Its caller workflow only defines triggers and pins the reviewed platform commit:

```yaml
jobs:
  execute:
    uses: quriospace/creator-workspace/.github/workflows/cw-command.yml@<PLATFORM_SHA>
    with:
      command: cw validate packages
      platform_ref: <PLATFORM_SHA>
    secrets: inherit
```

The caller repository configures its own Development and Production environments, variables and secrets. PR comments are restricted to owners, members and collaborators. The exact head repository and head SHA are resolved from the pull request; fork heads are supported when the workflow token can check them out.

The reusable workflow checks out the pinned Creator Workspace source at the workspace root, resolves the caller event's exact PR head repository and SHA (or the exact dispatched revision), checks out that revision into `app-source`, validates the app metadata and platform pin, then moves the app into `packages/apps/<app-id>`. The app ID comes from `package.json` at `creatorWorkspace.id` and must match `.creator-platform.json`'s `appId`. Both repositories must use the same full platform commit SHA. Unsupported caller events and malformed commands fail explicitly.

Before installation, the staging helper adds the app workspace and its npm link to the pinned platform `package-lock.json`. Every direct app dependency must already be represented in that lockfile; otherwise staging fails and the dependency must first be added to Creator Workspace and locked there. Both direct and reusable paths then run `npm ci` against the committed lockfile. No unlocked install or lockfile bypass is used.

## Revision and environment selection

| Invocation | Checkout | GitHub Environment |
| --- | --- | --- |
| PR comment | Exact PR head repository and SHA | Development |
| Manual dispatch from a non-main branch | Exact dispatched branch SHA | Development |
| Manual dispatch from `main` | Exact dispatched main SHA | Production |

Production is available only from `main`. Development is used for PR revisions and direct runs from other branches. The Production GitHub Environment's configured approval/reviewer settings remain effective; no additional workflow-specific confirmation or validation gate is added.

Every PR command must publish its result as a PR conversation comment. The job token declares both `issues: write` and `pull-requests: write`; the latter is required for the PR conversation comment API. Failure to create that comment fails the workflow run; the Actions summary is diagnostic output and is not a substitute for the required PR response. If a PR head changes while a command is running, the workflow reports the starting SHA and whether the current PR head differs. It does not fail, cancel or retry solely because the head changed.

## Dependency installation and secrets

The workflow installs the npm workspace dependency graph once before preparing or executing the command. Direct monorepo commands use the committed lockfile with `npm ci`. Reusable app calls extend the pinned platform lockfile with the staged app workspace only when all of its declared dependencies are already locked, then use the same `npm ci` command. Neither path runs package lifecycle scripts during installation.

The workflow selects the GitHub Environment and passes its configured variables and secrets to the CLI execution step without parsing command types or deciding which provider credentials a command needs. The CLI and operation packages own credential use and subprocess isolation: package validation, repository tests, application builds and local tests run child processes with allowlisted environments; live-test modules run with a sanitized process environment. Deployment and migration providers receive the credentials required by their declared operations. Development and Production should point to separate resources and use separate least-privilege credentials.

For app repositories, configure required variables and secrets in that repository's Development and Production environments. The reusable workflow does not read secrets from the Creator Workspace repository.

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

## Local project commands

The root npm scripts call the public `cw` CLI directly. They are local convenience commands; GitHub PR comments and manual dispatch continue to invoke `cw` commands directly.

```sh
npm test
npm run validate
npm run cw -- apps list
npm run cw:workflow -- deploy --app idea-garden --profile preview
npm run deploy:idea-garden
npm run deploy:identity-hub
```

The deployment commands run the selected application's Preview `prepare -> deploy -> live verify` workflow. They use `.env.preview` by default, do not run migrations and cannot select Production. Copy `.env.sample` to `.env.preview` and replace the placeholders first. CLI output is captured under `.output/runs/`. In GitHub, command success reflects command preparation, execution and (where applicable) the structured operation result. Diagnostics verification and artifact upload are reported separately; failures to retain diagnostics do not misreport a successful operation as failed. The workflow uploads diagnostics once and does not download them again merely to verify its own upload.

## Runner

The workflow uses repository variable `PREFERRED_RUNNER` when set, otherwise `ubuntu-latest`. Its Node-based helper scripts are covered by root tests and do not require a separate workflow edit when their verification rules change. Self-hosted runners must be isolated and clean between jobs.
