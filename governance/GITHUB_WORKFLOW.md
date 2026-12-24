# GitHub Actions operations

GitHub Actions is a thin execution adapter for the platform CLI. It chooses the source revision and GitHub Environment, checks out that exact revision, installs the declared npm workspace dependency graph, exposes environment values only to the command execution step, and invokes `cw`. Command parsing, application discovery, validation, operation sequencing, deployment, migration and result generation belong to the CLI and its packages.

## Workflow inventory and triggers

| Workflow | Trigger | Responsibility |
| --- | --- | --- |
| `.github/workflows/cw-command.yml` | PR issue comments beginning with `cw ` or `/cw `; explicit manual `workflow_dispatch`; reusable `workflow_call` | Run an explicitly requested command in either the monorepo or an independent application repository. |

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

The same workflow is callable from an independent app repository through `workflow_call`. The app repository keeps only a trigger/caller file; command resolution, authorization, source checkout, workspace integration, dependency installation, execution, diagnostics and reporting remain here.

A minimal caller looks like this (replace the workflow SHA with the reviewed Creator Workspace commit that contains this reusable workflow, and keep `platform_ref` equal to the app's `.creator-platform.json` `ref`):

```yaml
name: Run cw command
on:
  issue_comment:
    types: [created]
  workflow_dispatch:
    inputs:
      command:
        description: A single cw command
        required: true
        type: string
permissions:
  contents: read
  issues: write
  pull-requests: write
jobs:
  execute:
    uses: quriospace/creator-workspace/.github/workflows/cw-command.yml@<REUSABLE_WORKFLOW_SHA>
    with:
      source_mode: external
      platform_ref: <APP_PLATFORM_SHA>
    secrets: inherit
```

The reusable workflow uses the caller repository's event, GitHub token, variables, secrets and Development/Production environments. Configure those environments in the app repository. PR comments are limited to owners, members and collaborators and to same-repository PR heads. Fork PRs are rejected before checkout or secret exposure.

For external execution it:
1. Checks out the exact app PR head or dispatched branch SHA.
2. Validates `.creator-platform.json`, contract-v2 app ID and full platform source SHA.
3. Checks out the pinned Creator Workspace source and stages the app at `packages/apps/<app-id>`.
4. Installs the combined npm workspace dependency graph once, then invokes the same platform CLI and diagnostics/reporting helpers used by monorepo execution.

Pin the reusable workflow reference and `platform_ref` to the same full commit SHA. That single SHA versions both the GitHub adapter and the platform CLI/packages, avoiding a workflow/runtime version mismatch. Keep it synchronized with `.creator-platform.json`; never use a moving branch or tag.

The platform repository's direct PR-comment and manual-dispatch entry points default to `source_mode: monorepo`; no existing monorepo command changes are required.

## Revision and environment selection

| Invocation | Checkout | GitHub Environment |
| --- | --- | --- |
| PR comment | Exact PR head repository and SHA | Development |
| Manual dispatch from a non-main branch | Exact dispatched branch SHA | Development |
| Manual dispatch from `main` | Exact dispatched main SHA | Production |

Production is available only from `main`. Development is used for PR revisions and direct runs from other branches. The Production GitHub Environment's configured approval/reviewer settings remain effective; no additional workflow-specific confirmation or validation gate is added.

Every PR command must publish its result as a PR conversation comment. The job token declares both `issues: write` and `pull-requests: write`; the latter is required for the PR conversation comment API. Failure to create that comment fails the workflow run; the Actions summary is diagnostic output and is not a substitute for the required PR response. If a PR head changes while a command is running, the workflow reports the starting SHA and whether the current PR head differs. It does not fail, cancel or retry solely because the head changed.

## Dependency installation and secrets

The workflow installs the npm workspace dependency graph once before preparing or executing the command. Monorepo execution uses the committed lockfile with `npm ci`. Independent app execution stages the app under the platform's existing `packages/apps/*` workspace and installs the combined dependency graph with lockfile writes disabled. Neither mode runs package lifecycle scripts during installation.

The workflow selects the GitHub Environment and passes its configured variables and secrets to the CLI execution step without parsing command types or deciding which provider credentials a command needs. The CLI and operation packages own credential use and subprocess isolation: package validation, repository tests, application builds and local tests run child processes with allowlisted environments; live-test modules run with a sanitized process environment. Deployment and migration providers receive the credentials required by their declared operations. Development and Production should point to separate resources and use separate least-privilege credentials.

For independent app repositories, configure the same variables and secrets in that app repository's Development and Production environments. The reusable workflow does not read secrets from the Creator Workspace repository.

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
