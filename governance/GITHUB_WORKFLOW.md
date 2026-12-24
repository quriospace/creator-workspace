# GitHub Actions operations

GitHub Actions is a thin execution adapter for the platform CLI. It chooses the source revision and GitHub Environment, checks out that exact revision, installs the declared npm workspace dependency graph, exposes environment values only to the command execution step, and invokes `cw`. Command parsing, application discovery, validation, operation sequencing, deployment, migration and result generation belong to the CLI and its packages.

## Workflow inventory and triggers

| Workflow | Trigger | Responsibility |
| --- | --- | --- |
| `.github/workflows/cw-command.yml` | PR issue comments beginning with `cw ` or `/cw `; explicit manual `workflow_dispatch` | Check out the requested PR-head or dispatch revision, select Development or Production, install workspace dependencies and invoke the requested CLI command. |

There are no automatic package-validation workflows, push validation triggers or PR-close cleanup triggers. A PR commit or push to `main` does not automatically run package checks. Authors choose which command and validation group to run. An explicit `cw validate packages` command validates package declarations and selected package checks; `--group all` adds every declared group. It does not run root tests. Run `npm test` for root integration tests or `npm run validate` for root tests followed by required package validation. Other `cw` commands execute only the requested operation.

No separate deploy, migration, package-validation or Browser MCP workflow is maintained. Those operations are invoked as ordinary `cw` commands.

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
cw tools deploy --tool browser-mcp --profile preview
```

Manual dispatch accepts the same command text from **Actions → Run cw command → Run workflow**. It runs only the requested command; it does not add an implicit validation stage.

Use `cw workflow deploy` for the complete Preview lifecycle (`test -> build -> deploy -> live verify`). The orchestration passes the deployment provider's returned HTTPS URL directly to the live-test operation. A standalone `cw test:live` command verifies an existing deployment and therefore requires `IDEA_GARDEN_APP_BASE_URL` / `IDENTITY_HUB_APP_BASE_URL` or `APP_BASE_URL` to be configured. A missing standalone target URL does not indicate a deployment failure.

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

The workflow installs the npm workspace dependency graph once, from the repository root, before preparing or executing the command. Pre-upload diagnostics checks and command reporting are implemented in `.github/scripts/verify-diagnostics.mjs` and `.github/scripts/report-command.mjs`, so the workflow YAML remains focused on GitHub-specific orchestration. It does not run application-specific postinstall bootstraps, recursively install local packages or install provider dependencies during operations.

The workflow selects the GitHub Environment and passes its configured variables and secrets to the CLI execution step without parsing command types or deciding which provider credentials a command needs. Browser MCP receives `MCP_ALLOWED_DOMAINS` mapped from the existing `BROWSER_MCP_ALLOWED_DOMAINS` GitHub variable. Its package-scoped `MCP_TURNSTILE_SITE_KEY` and `MCP_TURNSTILE_SECRET_KEY` aliases map from the existing `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` GitHub settings, following the same `APP_CONFIG_*` pattern. `MCP_OAUTH_PASSPHRASE` reuses the existing same-named secret. The CLI and operation packages own credential use and subprocess isolation: package validation, repository tests, application builds and local tests run child processes with allowlisted environments; live-test modules run with a sanitized process environment. Deployment and migration providers receive the credentials required by their declared operations. Development and Production should point to separate resources and use separate least-privilege credentials.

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
| `BROWSER_MCP_ALLOWED_DOMAINS` | Browser MCP exact-host allowlist (variable; mapped to package env `MCP_ALLOWED_DOMAINS`). |
| `MCP_OAUTH_PASSPHRASE` | Browser MCP OAuth passphrase (secret; reused existing MCP setting). |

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

## Browser MCP developer service

Browser MCP is an ordinary registered `cw` developer tool with exactly two persistent Worker/KV targets. PR comments execute the exact latest PR head against the shared Preview target with Development credentials; non-main dispatches use that same Preview target. Dispatch from `main` uses Production credentials and a separate Production target. PR numbers do not affect resource naming, and there is no per-PR resource or cleanup lifecycle. The workflow maps the existing Turnstile settings to the package-scoped `MCP_TURNSTILE_SITE_KEY` and `MCP_TURNSTILE_SECRET_KEY` environment names, following the `APP_CONFIG_*` convention. It reuses `MCP_OAUTH_PASSPHRASE` directly. See [Browser MCP service direction](BROWSER_EXECUTION_DIRECTION.md).
