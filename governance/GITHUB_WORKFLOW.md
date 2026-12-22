# GitHub Actions operations

GitHub Actions is the execution and security boundary for repository operations. Platform packages provide reusable application discovery, operation and workflow semantics; workflows retain event authorization, revision freshness, permissions, environment selection, approvals, concurrency and artifact transfer.

## Workflow inventory

| Workflow | Trigger | Responsibility |
| --- | --- | --- |
| `.github/workflows/validate-workspace.yml` | PRs, pushes to main, manual dispatch and trusted PR comments | Validate package declarations and run selected package validation tiers. |
| `.github/workflows/cw-command.yml` | Trusted PR comments and manual dispatch from main | Execute one platform CLI command with Development or Production environment credentials. |
| `.github/workflows/deploy-app-preview.yml` | Authorized `/deploy-app-preview <app>` PR comment | Authorize the exact PR merge revision and invoke the shared deployment workflow with Preview profile. |
| `.github/workflows/deploy-app-production.yml` | Manual dispatch from main | Require explicit confirmation and exact-main validation, then invoke the shared deployment workflow with Production profile. |
| `.github/workflows/run-deploy-app.yml` | Reusable workflow call | Run prepare, deploy and verify stages with profile-specific credentials and artifact transfer. |
| `.github/workflows/migrate-app-preview.yml` | Manual dispatch from main | Fix the target to Preview and invoke the shared migration workflow. |
| `.github/workflows/migrate-app-production.yml` | Manual dispatch from main | Fix the target to Production and invoke the shared migration workflow. |
| `.github/workflows/run-migrate-app.yml` | Reusable workflow call | Validate the migration declaration and execute the explicit plan/apply operation. |

## Package validation

The validation workflow has two responsibilities:

1. **Package manifest validation** runs automatically on PRs and pushes to main. It validates package manifests and validation declarations, lints the relevant workflow files, and runs platform policy tests.
2. **Requested package validation** runs from manual dispatch or trusted PR comments. It selects a package tier (`must`, `browser` or `all`), one package and its dependents, all packages, or the packages affected by an exact base/head comparison.

Trusted PR comments support:

```text
/validate-workspace
/validate-workspace group-must
/validate-workspace group-browser
/validate-workspace scope-changed
/validate-workspace scope-changed group-must
/validate-workspace skip-dependents
/validate-package must
/validate-package browser
/validate-package all
/validate-package <package-id>
/validate-package <package-id> group-browser
```

Only OWNER, MEMBER or COLLABORATOR comments on an open same-repository PR targeting main are accepted. Validation checks are attached to the exact PR HEAD and include the PR base SHA in their summary. A PR revision change during validation fails the check. Changed-scope validation uses the exact base/head revisions and must not be used without both.

Manual dispatch runs from main. It can validate main or a selected open PR by PR number. The full workspace mode is separate from package-tier mode. The default package tier is `all`; Preview and Production gates use the required `must` tier plus package-manifest validation.

## Preview deployment

1. On an open same-repository PR targeting main, an authorized contributor comments:

   ```text
   /deploy-app-preview idea-garden
   ```

2. The entry workflow verifies commenter association, PR state/base/head repository, application contract, required-tier validation and package-manifest validation. If the required-tier check is missing or stale, it dispatches validation for the exact PR HEAD and waits for the result.
3. The reusable workflow runs `cw workflow deploy --stage prepare` against the prospective PR merge revision without deployment credentials. The artifact and operation journal are retained between jobs.
4. The deploy job rechecks PR HEAD/base/merge and exact-HEAD validation, deploys the same revision with Development credentials, then runs live tests without credentials while retaining the app-scoped Preview lock.
5. The PR receives the deployment result and Preview URL.

Preview executes PR-controlled platform, provider and application code with Development credentials during the deployment step. Development credentials and services must be isolated from Production and safe for arbitrary authorized PR code. GitHub environment separation is not a sandbox.

## Production deployment

1. Open **Actions → Deploy app production → Run workflow** with the workflow ref set to `main`.
2. Select the application and set `confirm_production` to `true`.
3. The entry workflow requires successful exact-main validation and package-manifest validation.
4. The reusable workflow builds and tests the exact main revision without deployment credentials, rechecks main and validation, deploys inside the protected Production environment, and runs live tests without deployment credentials.

Keep Production environment required reviewers enabled. Never pass deployment credentials to build, local test or live-test steps.

## Database migrations

Use **Migrate app Preview** or **Migrate app Production** from Actions with the workflow ref set to main. Select the application and `plan` or `apply`; enter `PLAN` or `MIGRATE` as confirmation. The entry workflows fix the target profile and the reusable executor validates the application's migration declaration. Plan is read-only; apply is explicit and serialized. Production apply remains subject to Production environment approval.

## Environment configuration

Configure Development and Production independently with separate least-privilege Cloudflare tokens and separate backend resources. The same variable/secret names are used in both GitHub Environments.

| Setting | Purpose |
| --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account identifier (variable). |
| `CLOUDFLARE_API_TOKEN` | Scoped deployment token (secret). |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | App/provider configuration (variables). |
| `SUPABASE_SERVICE_ROLE_KEY`, `DATA_DATABASE_URL` | Runtime/migration credentials (secrets, only passed to declaring operations). |
| `TURNSTILE_SITE_KEY` | Public Turnstile site key (variable). |
| `TURNSTILE_SECRET_KEY`, `TURNSTILE_SESSION_SECRET` | Turnstile credentials (secrets). |
| `IDENTITY_HUB_URL`, `IDENTITY_HUB_HOST`, `IDENTITY_COOKIE_DOMAIN`, `IDENTITY_ALLOWED_APP_ORIGINS` | Identity Hub configuration (variables). |
| `IDENTITY_COOKIE_SECRET` | Identity cookie signing secret (secret). |

The tenant cookie domain is shared across the two isolated environments so the Identity Hub and its applications can use the same parent-domain cookie scope:

| Setting | Development | Production |
| --- | --- | --- |
| `IDENTITY_COOKIE_DOMAIN` | `quriospace.workers.dev` | `quriospace.workers.dev` |

Production environment approval remains an additional boundary. Do not pass deployment credentials to application build, test or live-test commands.

## Runner selection

Jobs use repository variable `PREFERRED_RUNNER` when set, otherwise `ubuntu-latest`. Self-hosted runners must be isolated, least-privilege and clean between jobs. Do not use a personal workstation or a persistent runner with access to personal files, credentials or sensitive internal networks.

## Generic `cw` commands

On an open same-repository PR targeting main, an OWNER, MEMBER or COLLABORATOR can comment with one single-line command:

```text
cw test --app idea-garden
cw build --app idea-garden
cw deploy --app idea-garden
cw workflow deploy --app idea-garden
cw workflow migrate plan --app idea-garden
```

The command adapter checks out the exact PR HEAD and selects the Development GitHub Environment. The platform CLI parses the raw comment text; the workflow does not use `eval` or otherwise interpret the comment as shell code. It resolves one application, installs its dependency graph without credentials, then executes the command. Profile-aware commands are pinned to Preview; a conflicting explicit Production profile is rejected. The workflow reports the starting SHA and whether the PR HEAD changed during execution. A changed HEAD is reported but does not itself abort or retry the command.

For manual execution, open **Actions → Run cw command → Run workflow**, keep the workflow ref on `main`, enter a single-line `cw ...` command and set `confirm_production` to true. The workflow rechecks that main still matches the dispatched SHA and uses the protected Production GitHub Environment. Profile-aware commands are pinned to Production.

The command adapter passes the selected GitHub Environment's configured variables/secrets to the CLI execution step. Treat authorized PR code as trusted with the isolated Development credentials it receives: those credentials and reachable services must be least-privilege, non-production and safe for arbitrary authorized PR-controlled code. The Production path executes only the exact main revision and remains protected by Production environment approvals.
