# GitHub workflow operations

This is the single operational reference for repository GitHub Actions. Other governance documents link here rather than repeating workflow triggers, validation rules, runner selection or operating procedures.

## Workflow inventory

| File | Display name | Trigger | Responsibility |
| --- | --- | --- | --- |
| `.github/workflows/validate-workspace.yml` | Validate workspace | Authorized `/validate-workspace` PR comment; manual `workflow_dispatch` for main validation (or compatibility PR dispatch) | Validate the exact PR HEAD or current `main` commit. |
| `.github/workflows/deploy-preview.yml` | Deploy preview | Authorized `/deploy-preview` PR comment | Require PR validation for the exact current PR HEAD, build the prospective merge commit, deploy an isolated Preview and run smoke tests. |
| `.github/workflows/deploy-production.yml` | Deploy production | Manual `workflow_dispatch` only | Build and deploy the workspace Worker after confirmation and exact-main validation. |
| `.github/workflows/deploy-app-preview.yml` | Deploy app preview | Authorized `/deploy-app-preview <app>` PR comment | Build and deploy the exact prospective PR merge revision using Development-only credentials. |
| `.github/workflows/deploy-app-production.yml` | Deploy app production | Manual `workflow_dispatch` only | Build, deploy and live-test a selected package application in one protected Production job. |
| `.github/workflows/migrate-app.yml` | Migrate application database | Manual `workflow_dispatch` only | Run a confirmed migration against the selected Development or Production environment. |
| `.github/workflows/cleanup-preview.yml` | Cleanup Preview | Automatic `pull_request_target` closed event; manual `workflow_dispatch` with a PR number | Check Cloudflare for the PR-specific Preview and delete it if it exists, regardless of PR state or marker labels. |
| `.github/workflows/create-release-tags.yml` | Create release tags | Automatic `pull_request_target` closed event; manual `workflow_dispatch` with a merged PR number | For merged PRs to `main`, create immutable release tags only after exact-HEAD PR validation succeeds; manual dispatch retries the same checks. |

Validation and Preview deployment require explicit commands; Production deployment requires manual dispatch. Preview cleanup runs automatically when a PR closes and can also be dispatched manually for any PR number, including merged PRs. Release tagging runs automatically after a validated merge to `main` and can also be manually retried from the default branch with a merged PR number. Neither workflow deploys Preview or Production.

## Validation check names and merge protection

The validation workflow creates a GitHub Check Run directly on the commit being validated:

- **`PR validation`** — all selected validation groups passed for the exact PR HEAD, and the PR head and base did not change during validation.
- **`Main validation`** — all selected validation groups passed for the exact main commit, and `main` did not advance during the run.

The word *required* is not part of either check name. It is a branch-protection setting: GitHub can block merging unless a selected check has succeeded. Configure branch protection/rulesets for `main` to require the check named **`PR validation`** from **GitHub Actions**, and require the branch to be up to date. Do not select `Main validation` as the PR merge check; it is the post-merge Production prerequisite.

Checks are commit-specific. A new PR commit needs a new successful `PR validation` check. Preview and post-merge tagging look up the latest `PR validation` check on the exact PR HEAD; Production looks up `Main validation` on the exact current `main` SHA.

## Running validation

For PR validation, comment exactly `/validate-workspace` on the open PR as an owner, member or collaborator. The workflow runs from trusted `main`, checks out the PR's exact HEAD, detects the PR diff against its merge base and creates the **PR validation** check on that HEAD. Only the exact command is accepted; extra words do not trigger it.

For Main validation, open **Actions → Validate workspace → Run workflow**, keep the workflow ref set to `main`, and leave `pr_number` blank. The check is attached to the exact main SHA selected by the dispatch. The optional PR-number dispatch input remains available as a compatibility/manual path, but the supported PR command is `/validate-workspace`.

Fork PRs are not currently eligible; the PR branch must be in this repository. Downstream actions use the most recently created matching check for the same commit.

## Preview procedure

1. Comment exactly `/validate-workspace` and wait for **PR validation** to succeed on the current PR HEAD.
2. Comment exactly `/deploy-preview` on the open PR as an owner, member or collaborator.
   Requests for the same PR are serialized: an active deployment is not cancelled, and the exact-head freshness checks reject stale work.
3. The workspace Preview workflow builds the prospective merge commit without credentials and deploys through trusted default-branch tooling. The package-app Preview workflow runs the prospective merge revision's platform and application code in Development; that code can access Development credentials only, never Production credentials.
4. Verify the PR-specific Preview URL with synthetic, disposable data. Resource and security details are in [PR Preview environment](PREVIEW_ENVIRONMENT.md).
5. When the PR closes, **Cleanup Preview** checks Cloudflare for the PR-specific Preview and deletes it if present. If the automatic close-event run cannot start or complete, dispatch **Cleanup Preview** manually from the default branch and supply the PR number. This also works for already-merged PRs; cleanup does not depend on PR state or marker labels.

## Production procedure

Production deployment is never automatic. Both Production workflows build and deploy inside one job gated by the protected Production environment; secrets are mapped only into deployment steps.

1. Merge only after the exact PR HEAD has a successful **PR validation** check and branch protection accepts it.
2. After merge, dispatch **Validate workspace** from `main` with `pr_number` blank.
3. Wait for **Main validation** to succeed on the exact current main commit.
4. Dispatch **Deploy production** from `main` and set `confirm_production` to `true`.
5. Production independently checks **Main validation**, checks main freshness before changing Worker secrets and again before deployment, then runs the configured smoke test. GitHub Production environment approvals remain in force.

## Preview cleanup and release tags

**Cleanup Preview** is a standalone workflow. It runs automatically whenever a PR closes and also supports manual dispatch with a PR number. The workflow checks the actual Cloudflare Preview named `pr-<number>` by attempting an idempotent delete: an existing Preview is removed, while an already-absent Preview is treated as a successful no-op. PR open/merged state and marker labels do not gate cleanup. The workflow removes stale Preview marker labels after the Cloudflare check.

**Create release tags** is a separate workflow. It runs automatically when a PR is closed after being merged into `main`, and can be manually dispatched from the default branch with that merged PR number to retry a missed run. Both paths require the latest successful **PR validation** check for the exact merged PR HEAD and verify that the merge commit is in `main`. The trusted release-tagging script examines only the selected merge commit's release-request changes: if there are no new requests, it exits successfully without creating tags; already-created tags at that same commit are handled idempotently; existing tags are never moved.

Neither workflow deploys Preview or Production. Release tags are immutable; release requests are append-only. See [Versions and releases](VERSIONING.md).

## Runner selection

Every job in the validation, Preview, Production, Preview cleanup and release-tagging workflows uses this expression:

```yaml
runs-on: ${{ vars.PREFERRED_RUNNER || 'ubuntu-latest' }}
```

To use a self-hosted runner, add a **repository variable** (not a secret) under **Settings → Secrets and variables → Actions → Variables**:

- Name: `PREFERRED_RUNNER`
- Value: `self-hosted`

The runner must be registered to this repository (or an accessible organization runner group), online, and have the standard `self-hosted` label. GitHub's default self-hosted labels also identify its OS and architecture, but this workflow currently passes one label string, so the configured value must match a label on an eligible runner. Leave the variable unset or empty to use GitHub-hosted `ubuntu-latest`.

**Security warning:** this is a global runner choice. It routes validation, untrusted PR-controlled builds, Preview deployment, Production deployment and post-merge jobs to the selected runner. Deployment jobs can receive Cloudflare credentials and Production secrets. Do not use a personal workstation or a persistent runner with access to personal files, credentials or sensitive internal networks. Use an isolated, least-privilege, preferably ephemeral runner with restricted network access and clean state between jobs. Restrict who can change the repository variable and who can dispatch deployment workflows.

A single self-hosted runner executes only one job at a time, so the parallel validation groups will queue and take longer. The Playwright install step uses Linux system dependencies on Linux and the standard browser install on macOS. Linux and macOS self-hosted runners are supported; the runner must have a compatible architecture and enough disk space for Node dependencies and browser downloads. A runner that is offline, inaccessible, or lacks the requested label leaves jobs queued. There is deliberately no automatic cross-runner fallback.

## Bootstrap and testing

A workflow using `issue_comment` must exist on the default branch to receive comment events. For a controlled pre-merge test, temporarily add only the required workflow definitions to `main` in a clearly labelled bootstrap commit; then remove that bootstrap change with a normal revert commit after testing. Do not reset or force-push `main`, and do not merge the feature PR until its validation is complete. The comment-triggered validation runs the workflow from `main` but checks out the exact PR HEAD, so it exercises the PR's tests and workflow policy. Test Preview only against the intended isolated PR Preview resources. Never test Production deployment or cleanup against live resources without an explicit approved test plan.


## Deployment environments and configuration

Put deployment configuration in two GitHub Actions environments, not repository-level Actions variables or secrets:

- **Development**: Preview deployment, Preview cleanup and Development migrations. Allow deployments from `main`; no required reviewers by default.
- **Production**: Production deployment and Production migrations. Allow deployments from `main` only and retain required reviewers.

Environment branch rules constrain the workflow ref, not the workflow filename. GitHub loads `issue_comment` workflows from the default branch. The Preview workflow independently validates the PR and runs its merge revision only in Development. Production workflows require manual dispatch from `main`, explicit confirmation and exact-commit validation.

Use identical names in both environments:

| Kind | Name | Development | Production |
| --- | --- | --- | --- |
| Variable | `CLOUDFLARE_ACCOUNT_ID` | Development account | Production account |
| Variable | `SUPABASE_URL` | Development Supabase URL | Production Supabase URL |
| Variable | `SUPABASE_PUBLISHABLE_KEY` | Development publishable key | Production publishable key |
| Variable | `TURNSTILE_SITE_KEY` | Development site key | Production site key |
| Variable | `IDENTITY_HUB_URL` | Preview Identity Hub URL | Production Identity Hub URL |
| Variable | `IDENTITY_HUB_HOST` | Preview Identity Hub host | Production Identity Hub host |
| Variable | `IDENTITY_COOKIE_DOMAIN` | Preview cookie domain | Production cookie domain |
| Variable | `IDENTITY_ALLOWED_APP_ORIGINS` | JSON array of Preview app origins | JSON array of Production app origins |
| Variable | `OAUTH_KV_NAMESPACE_ID` | Preview OAuth KV namespace ID | Not used |
| Variable | `WORKER_PRODUCTION_URL` | Not used | Production Worker smoke-test URL |
| Secret | `CLOUDFLARE_API_TOKEN` | Development-scoped token | Production-scoped token |
| Secret | `SUPABASE_SERVICE_ROLE_KEY` | Development project service-role key | Production project service-role key |
| Secret | `TURNSTILE_SECRET_KEY` | Development Siteverify secret | Production Siteverify secret |
| Secret | `TURNSTILE_SESSION_SECRET` | Development session-signing secret | Production session-signing secret |
| Secret | `IDENTITY_COOKIE_SECRET` | Development Identity Hub cookie secret | Production Identity Hub cookie secret |
| Secret | `DATA_DATABASE_URL` | Development PostgreSQL connection string | Production PostgreSQL connection string |
| Secret | `MCP_OAUTH_PASSPHRASE` | Preview MCP passphrase | Not used |


### Moving the existing repository-level settings

Copy values into the environment with these names, then remove the old repository-level entries after a successful CI run:

| Current repository setting | New environment setting |
| --- | --- |
| `DEVELOPMENT_VITE_SUPABASE_URL` | Development variable `SUPABASE_URL` |
| `DEVELOPMENT_VITE_SUPABASE_PUBLISHABLE_KEY` | Development variable `SUPABASE_PUBLISHABLE_KEY` |
| `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY` | Development variable `TURNSTILE_SITE_KEY` |
| `DEVELOPMENT_OAUTH_KV_NAMESPACE_ID` | Development variable `OAUTH_KV_NAMESPACE_ID` |
| `DEVELOPMENT_IDENTITY_COOKIE_SECRET` | Development secret `IDENTITY_COOKIE_SECRET` |
| `DEVELOPMENT_TURNSTILE_SECRET_KEY` | Development secret `TURNSTILE_SECRET_KEY` |
| `DEVELOPMENT_TURNSTILE_SESSION_SECRET` | Development secret `TURNSTILE_SESSION_SECRET` |
| `DEVELOPMENT_SUPABASE_SERVICE_ROLE_KEY` | Development secret `SUPABASE_SERVICE_ROLE_KEY` |
| `DEVELOPMENT_MCP_OAUTH_PASSPHRASE` | Development secret `MCP_OAUTH_PASSPHRASE` |
| `PRODUCTION_VITE_SUPABASE_URL` | Production variable `SUPABASE_URL` |
| `PRODUCTION_VITE_SUPABASE_PUBLISHABLE_KEY` | Production variable `SUPABASE_PUBLISHABLE_KEY` |
| `PRODUCTION_VITE_TURNSTILE_SITE_KEY` | Production variable `TURNSTILE_SITE_KEY` |
| `PRODUCTION_IDENTITY_COOKIE_SECRET` | Production secret `IDENTITY_COOKIE_SECRET` |
| `PRODUCTION_TURNSTILE_SECRET_KEY` | Production secret `TURNSTILE_SECRET_KEY` |
| `PRODUCTION_TURNSTILE_SESSION_SECRET` | Production secret `TURNSTILE_SESSION_SECRET` |
| `PRODUCTION_SUPABASE_SERVICE_ROLE_KEY` | Production secret `SUPABASE_SERVICE_ROLE_KEY` |
| `CLOUDFLARE_ACCOUNT_ID` | Set `CLOUDFLARE_ACCOUNT_ID` independently in both environments |
| `WORKER_PRODUCTION_URL` | Production variable `WORKER_PRODUCTION_URL` |
| `DATA_DATABASE_URL` | Set `DATA_DATABASE_URL` independently in both environments |

Create separate `CLOUDFLARE_API_TOKEN` secrets in the two environments; do not copy one broad token into both. Use a Development Supabase project/service-role key and a Production Supabase project/service-role key. Likewise, use separate PostgreSQL connection strings for `DATA_DATABASE_URL`.

The following app-specific values were previously hardcoded in the package-app deployment workflow. Add them as environment variables:

| Variable | Development value | Production value |
| --- | --- | --- |
| `IDENTITY_HUB_URL` | `https://identity-hub-preview.quriospace.workers.dev` | `https://identity-hub.quriospace.workers.dev` |
| `IDENTITY_HUB_HOST` | `identity-hub-preview.quriospace.workers.dev` | `identity-hub.quriospace.workers.dev` |
| `IDENTITY_COOKIE_DOMAIN` | `identity-hub-preview.quriospace.workers.dev` | `quriospace.workers.dev` |
| `IDENTITY_ALLOWED_APP_ORIGINS` | `["https://idea-garden-preview.quriospace.workers.dev"]` | `["https://idea-garden.quriospace.workers.dev"]` |

Keep `PREFERRED_RUNNER` as a repository variable: it is global runner infrastructure, evaluated before environment selection, not an app/deployment credential. Never reuse Production Supabase credentials or database connection strings in Development. Development jobs execute PR-controlled platform/app code and may read Development secrets explicitly mapped into their deployment step; Production secrets must exist only in Production. Remove old repository-level `DEVELOPMENT_*` and `PRODUCTION_*` entries after populating the environments and merging the new workflows.
