# GitHub Actions operations

This is the operational reference for the workflows currently maintained in this repository. It documents their triggers, validation requirements, environment boundaries and procedures.

## Workflow inventory

| File | Display name | Trigger | Responsibility |
| --- | --- | --- | --- |
| `.github/workflows/validate-package-platform.yml` | Validate package platform | Pull requests changing package/platform, application, test, workflow or documentation paths; pushes to `main` | Install and test platform, provider, runtime, capability and application packages; verify deployment workflow policy; build the reference applications. |
| `.github/workflows/deploy-app-preview.yml` | Deploy app preview | Authorized `/deploy-app-preview <application-id>` PR comment | Validate the request and exact PR revision, then call the reusable application deployment workflow with the Preview profile. |
| `.github/workflows/deploy-app-production.yml` | Deploy app production | Manual `workflow_dispatch` from `main` | Require explicit Production confirmation and successful package validation for the exact `main` commit, then call the reusable application deployment workflow. |
| `.github/workflows/deploy-app.yml` | Deploy package application | Reusable `workflow_call` | Execute Preview or Production application test, build, deployment and live-test operations with profile-specific environment credentials. |
| `.github/workflows/migrate-app-preview.yml` | Migrate app Preview | Manual `workflow_dispatch` from `main` | Fix the target profile to Preview and pass the selected application and explicit migration operation to the reusable migration workflow. |
| `.github/workflows/migrate-app-production.yml` | Migrate app Production | Manual `workflow_dispatch` from `main` | Fix the target profile to Production and pass the selected application and explicit migration operation to the reusable migration workflow. |
| `.github/workflows/migrate-app.yml` | Migrate application database | Reusable `workflow_call` | Validate the application migration contract, check the exact `main` revision and package validation, then execute the requested plan or apply operation. |

## Package validation

The `Validate package platform` workflow runs automatically on relevant pull-request changes and pushes to `main`. Its `package-contracts` job installs and tests the platform, provider, runtime, capability and application packages, checks deployment workflow policy, and builds Identity Hub and Idea Garden.

The GitHub check context is **`package-contracts`**. Preview and Production deployment require the latest successful `package-contracts` check for the exact source commit. The workflow is not triggered by a slash command; there is no manual package-validation comment command.

## Preview deployment

1. On an open same-repository PR targeting `main`, an owner, member or collaborator comments:

   ```text
   /deploy-app-preview <application-id>
   ```

   The application selector may be the short application ID (for example, `idea-garden`) or its canonical package path (for example, `packages/apps/idea-garden`).

2. The authorization job checks the commenter association, PR state and base, selected application contract, successful `package-contracts` check for the exact PR HEAD, and availability of a clean prospective merge commit.
3. The reusable workflow builds and tests the exact prospective PR merge revision in the Development environment without deployment credentials.
4. The deployment job checks out that same authorized revision, stages the validated artifact, rechecks PR HEAD/base/merge and package validation, and deploys with Development credentials. The Preview deployment lock serializes deployments.
5. App-owned live tests run against the deployed application without deployment credentials. The command posts a PR comment with the result, source revision, Preview URL and job outcomes.

The Preview deployment step runs platform/provider/application code from the PR merge revision and receives Development credentials. The deployed application also receives its declared Development runtime bindings. Keep Development credentials and data isolated, least-privilege and safe for PR-controlled code. GitHub environment separation is not a sandbox.

## Production deployment

1. Open **Actions → Deploy app production → Run workflow** and set the workflow ref to `main`.
2. Select the application and set `confirm_production` to `true`.
3. The entry point requires a successful `package-contracts` check for the exact `main` commit.
4. The reusable workflow enters the protected Production environment, tests and builds that exact commit without deployment credentials, rechecks `main` and package validation, deploys with Production credentials, and runs app-owned live tests without deployment credentials.

Production deployment is manual. The Production GitHub Environment's required reviewers remain an additional approval boundary.

## Database migrations

Use **Migrate app Preview** or **Migrate app Production** from **Actions**, with the workflow ref set to `main`. Select the application and `plan` or `apply`. Enter `PLAN` for a plan or `MIGRATE` to apply.

Each entry point fixes the target profile. The reusable migration workflow verifies the application migration declaration, checks that `main` has not advanced, requires successful exact-commit `package-contracts` validation, and uses the selected environment's `DATA_DATABASE_URL`. Plan is read-only. Apply is explicit and serialized; Production applies remain subject to Production environment approval.

## Environment configuration

Populate Development and Production independently. Use separate least-privilege Cloudflare tokens and separate backend resources. Values below are profile-specific; the same variable/secret names are used in both GitHub Environments.

| Setting | Development | Production |
| --- | --- | --- |
| `IDENTITY_HUB_URL` | `https://identity-hub-preview.quriospace.workers.dev` | `https://identity-hub.quriospace.workers.dev` |
| `IDENTITY_HUB_HOST` | `identity-hub-preview.quriospace.workers.dev` | `identity-hub.quriospace.workers.dev` |
| `IDENTITY_COOKIE_DOMAIN` | `quriospace.workers.dev` | `quriospace.workers.dev` |
| `IDENTITY_ALLOWED_APP_ORIGINS` | `["https://idea-garden-preview.quriospace.workers.dev"]` | `["https://idea-garden.quriospace.workers.dev"]` |

Configure these as GitHub **variables** in both environments: `CLOUDFLARE_ACCOUNT_ID`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `TURNSTILE_SITE_KEY`, `IDENTITY_HUB_URL`, `IDENTITY_HUB_HOST`, `IDENTITY_COOKIE_DOMAIN` and `IDENTITY_ALLOWED_APP_ORIGINS`.

Configure these as GitHub **secrets** in both environments: `CLOUDFLARE_API_TOKEN`, `IDENTITY_COOKIE_SECRET`, `TURNSTILE_SECRET_KEY`, `TURNSTILE_SESSION_SECRET`, `SUPABASE_SERVICE_ROLE_KEY` and `DATA_DATABASE_URL`. Application/backend secrets are consumed only by the application or operation that declares them; `DATA_DATABASE_URL` is used for migrations.

Keep Production environment approval enabled. Do not pass deployment credentials to application build, test or live-test commands. Only the deployment operation receives the secrets it requires.

## Runner selection

Jobs use the repository variable `PREFERRED_RUNNER` when set, otherwise `ubuntu-latest`. A self-hosted runner must be isolated, least-privilege and clean between jobs. Do not use a personal workstation or a persistent runner with access to personal files, credentials or sensitive internal networks. The selected runner is used for validation and deployment jobs, so its security posture must account for both PR-controlled build/test code and credentialed deployment steps.
