# GitHub Actions operations

GitHub Actions is a thin execution adapter for the platform CLI. It chooses the source revision and GitHub Environment, exposes that environment's configured values, and invokes `cw`. Command parsing, application discovery, validation, operation sequencing, deployment, migration and result generation belong to the platform CLI and its packages.

## Workflow inventory

| Workflow | Trigger | Responsibility |
| --- | --- | --- |
| `.github/workflows/cw-command.yml` | PR issue comments and manual workflow dispatch | Check out the exact requested revision, select Development or Production, expose environment values and invoke the platform CLI. |

No separate deploy, migration or package-validation workflow is maintained. Those operations are CLI commands.

## Commands

PR comments accept a single-line command beginning with `cw ` or `/cw `:

```text
cw test --app idea-garden
cw build --app idea-garden
cw deploy --app idea-garden
cw workflow deploy --app idea-garden
cw workflow migrate plan --app idea-garden
cw validate packages --variant must
```

Manual dispatch accepts the same command text from **Actions → Run cw command → Run workflow**.

## Revision and environment selection

| Invocation | Checkout | GitHub Environment |
| --- | --- | --- |
| PR comment | Exact PR head repository and SHA | Development |
| Manual dispatch from a non-main branch | Exact dispatched branch SHA | Development |
| Manual dispatch from `main` | Exact dispatched main SHA | Production |

Production is available only from `main`. Development is used for PR revisions and direct runs from other branches. The Production GitHub Environment's configured approval/reviewer settings remain effective; no additional workflow-specific confirmation or validation gate is added.

There are no workflow-side PR author, repository, target-branch, validation or freshness restrictions. The workflow does not require PR checks to pass before invoking the CLI.

If a PR head changes while a command is running, the workflow reports the starting SHA and whether the current PR head differs. It does not fail, cancel or retry solely because the head changed.

## Environment values

Development and Production should define corresponding variable/secret names but point to separate resources and use separate least-privilege credentials. The workflow makes configured values available to the CLI; the CLI and operation/provider packages decide which values are needed by each operation. This keeps GitHub execution consistent with local `.env` behavior and avoids a second workflow-owned credential-routing implementation.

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

## Runner

The workflow uses repository variable `PREFERRED_RUNNER` when set, otherwise `ubuntu-latest`. Self-hosted runners must be isolated and clean between jobs.
