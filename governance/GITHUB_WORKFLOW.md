# GitHub workflow operations

This is the single operational reference for repository GitHub Actions. Other governance documents link here rather than repeating workflow triggers, validation rules, runner selection or operating procedures.

## Browser MCP deployment

Browser MCP is an independent developer tool and has two Development deployment entry points:

| Workflow | Trigger | Source and purpose |
| --- | --- | --- |
| **Deploy browser MCP development** (`.github/workflows/deploy-browser-mcp-development.yml`) | Manual dispatch from `main`, with `confirm_development=true` | Fixes the Development profile and current `main` source revision, then calls the shared executor. |
| **Run browser MCP** (`.github/workflows/run-deploy-browser-mcp.yml`) | Reusable `workflow_call` only | Shared Browser MCP package test/build and credentialed Development deployment executor; checks out source and trusted deployment revisions separately. |
| **Deploy browser MCP preview** (`.github/workflows/deploy-browser-mcp-preview.yml`) | Authorized `/deploy-browser-mcp-preview` PR comment | Builds the exact PR merge revision and deploys a dedicated Worker and OAuth KV namespace. |
| **Cleanup browser MCP preview** (`.github/workflows/cleanup-browser-mcp-preview.yml`) | Automatic PR-close event | Deletes that PR's Worker and OAuth KV namespace. |

Both deployment workflows use the same `Development` GitHub Environment and require `BROWSER_MCP_ALLOWED_DOMAINS`. Set it in **Settings → Environments → Development → Environment variables** as a comma-separated list of exact DNS hostnames, for example `staging.example.com,app.example.test`. Do not include schemes, ports, paths, wildcards, IP addresses or single-label hosts. Subdomains must be listed separately. An empty or invalid list blocks deployment and Worker startup. The Worker passes these hostnames to Playwright MCP's network `allowedOrigins` request interception and blocks service workers; browser requests to other hosts are aborted.

The shared Worker is named `creator-workspace-browser-mcp` and uses a persistent OAuth KV namespace. PR workers and namespaces are isolated by PR number and are removed on PR close. Both modes use Development Browser Run, Turnstile and OAuth passphrase configuration. No Production Browser MCP deployment exists. See [Browser MCP developer service](BROWSER_EXECUTION_DIRECTION.md).

Required Development environment configuration:
- Variable: `CLOUDFLARE_ACCOUNT_ID`
- Variable: `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY`
- Variable: `BROWSER_MCP_ALLOWED_DOMAINS`
- Secret: `CLOUDFLARE_API_TOKEN` (least privilege for Development resources only)
- Secret: `DEVELOPMENT_TURNSTILE_SECRET_KEY`
- Secret: `DEVELOPMENT_MCP_OAUTH_PASSPHRASE` (at least 32 characters)

The shared executor runs package tests and builds the bundle from the selected source revision without Cloudflare credentials. Its deployment job separately checks out the trusted deployment revision, enters the Development environment and receives secrets. The Preview entry point authorizes the exact PR revision and passes it to the executor; the executor rechecks PR freshness and required checks immediately before using credentials. The shared service deployment is serialized globally; PR deployments and cleanup are serialized per PR. Never place Production credentials or data in Development. Use synthetic, disposable browser content only.

## Workflow inventory

| File | Display name | Trigger | Responsibility |
| --- | --- | --- | --- |
| `.github/workflows/validate-workspace.yml` | Validate workspace | Automatic `Package manifest validation` on PR open/update/reopen and pushes to `main`; authorized `/validate-workspace` and `/validate-package` comments; manual `workflow_dispatch` | Sole package-based validation entry point. Both command families use `cw validate packages` and share package discovery, selection and execution. |
| `.github/workflows/deploy-preview.yml` | Deploy preview | Authorized `/deploy-preview` PR comment | Require PR validation for the exact current PR HEAD, build the prospective merge commit, deploy an isolated Preview and run smoke tests. |
| `.github/workflows/deploy-app-preview.yml` | Deploy app preview | Authorized command `/deploy-app-preview <app>` | Authorize and deploy the exact PR revision through the shared package-app workflow, then post a success/failure summary on the PR. |
| `.github/workflows/run-deploy-app.yml` | Run deploy app | Reusable `workflow_call` only | Shared Preview/Production executor; Preview builds, deploys and live-tests the same authorized PR merge revision using isolated Development credentials; Production requires exact Main and package validation. |
| `.github/workflows/deploy-production.yml` | Deploy production | Manual `workflow_dispatch` only | Require confirmation and Main validation for the exact current `main` SHA, then deploy through the Production environment. |
| `.github/workflows/deploy-app-production.yml` | Deploy app production | Manual `workflow_dispatch` only | Require confirmation plus exact-commit Main validation and Package manifest validation before calling the shared package-app deployment workflow. |
| `.github/workflows/run-migrate-app.yml` | Run migrate app | Reusable `workflow_call` only | Serialize migrations per environment; require package validation, and require Main validation for Production. |
| `.github/workflows/migrate-app-preview.yml` | Migrate app preview | Manual `workflow_dispatch` only | Fix the Development profile and require explicit `PLAN` or `MIGRATE` confirmation. |
| `.github/workflows/migrate-app-production.yml` | Migrate app production | Manual `workflow_dispatch` only | Fix the Production profile; require Main/package validation and Production environment approval. |
| `.github/workflows/cleanup-preview.yml` | Cleanup Preview | Automatic `pull_request_target` closed event; manual `workflow_dispatch` with a PR number | Check Cloudflare for the PR-specific Preview and delete it if it exists, regardless of PR state or marker labels. |
| `.github/workflows/create-release-tags.yml` | Create release tags | Automatic `pull_request_target` closed event; manual `workflow_dispatch` with a merged PR number | For merged PRs to `main`, create immutable release tags only after exact-HEAD PR validation succeeds; manual dispatch retries the same checks. |

Validation and Preview deployment require explicit commands; Production deployment requires manual dispatch. Preview cleanup runs automatically when a PR closes and can also be dispatched manually for any PR number, including merged PRs. Release tagging runs automatically after a validated merge to `main` and can also be manually retried from the default branch with a merged PR number. Neither workflow deploys Preview or Production.

## Validation check names and merge protection

The validation workflow creates a GitHub Check Run directly on the commit being validated:

- **`PR validation`** — all selected validation groups passed for the exact PR HEAD, and the PR head and base did not change during validation.
- **`Main validation`** — all selected validation groups passed for the exact main commit, and `main` did not advance during the run.
- **`Package manifest validation`** — package manifests, package-owned validation declarations, package workflow syntax and platform policy tests passed for the exact PR HEAD or main commit. The workflow job is displayed as **`Validate package manifests`**; it creates the stable check named **`Package manifest validation`**. This automatic PR/push check is distinct from the requested `/validate-package` checks and is required by package-app Preview, Production and migration gates.
- **`Package validation: required tier`** — the required package validation groups passed for the exact PR HEAD. This is the package-architecture replacement for the legacy `PR validation` check in package-app and Browser MCP Preview authorization.
- **`Package validation: browser tier`** and **`Package validation: full suite`** — the browser-only and complete package validation tiers passed for the exact PR HEAD.
- **`Package validation: <package-id> + dependents`** — all declared checks passed for the selected package and its transitive dependents.

For the package-based flow, configure branch protection/rulesets for `main` to require **`Package manifest validation`** and **`Package validation: required tier`** from **GitHub Actions**, and require the branch to be up to date. The full-workspace `/validate-workspace` profile creates the stable `PR validation` check; the required-tier package profile remains a distinct check for package Preview gates. `Main validation` is the post-merge Production prerequisite.

Checks are commit-specific. A new PR commit needs new successful `Package manifest validation` and `Package validation: required tier` checks. Package-app and Browser MCP Preview look up the required-tier check on the exact PR HEAD; the workspace Preview and release-tagging workflows look up `PR validation`. Production looks up `Main validation` on the exact current `main` SHA.

## Running validation

`/validate-workspace` validates all packages and all groups by default. Add `scope-changed` to select packages whose owned paths changed, `group-must` or `group-browser` to narrow validation, and `skip-dependents` to omit reverse/transitive dependents. Example: `/validate-workspace scope-changed group-must skip-dependents`. `/validate-package <package-id>` validates the named package and its transitive dependents using all groups by default; optional group flags and `skip-dependents` are supported. Package IDs may be package names or declared Creator Workspace application IDs. `/validate-package must`, `/validate-package browser` and `/validate-package all` are explicit tier aliases; the default is `all`, never `must`. Both command families are routed by the single `validate-workspace.yml` workflow and use the same `cw validate packages` engine. Exact base/head revisions are passed only for changed scope; full validation does not need a manually supplied target SHA. An empty package-owned change set fails rather than silently selecting all. Unknown/unowned paths fail safe by selecting all packages.

For Main validation, open **Actions → Validate workspace → Run workflow**, keep the workflow ref set to `main`, select `workspace` as the validation mode, and leave `pr_number` blank. The workflow uses the dispatch's exact `github.sha` and verifies that `main` has not advanced; no `target_sha` input is needed. Select `package` mode only when you explicitly want a package-tier check such as `Package validation: required tier`. The optional PR-number dispatch input remains available for package validation against an open same-repository PR.

Fork PRs are not currently eligible; the PR branch must be in this repository. Downstream actions use the most recently created matching check for the same commit.


The `cw` executable is a thin entrypoint. Argument parsing, package validation, application discovery, operation execution, and output/error handling are separated into CLI modules under `packages/platform/cli/src/`; the orchestration package exports package validation from its public index rather than from the application-workflow module.

## Preview procedure

1. Comment exactly `/validate-workspace` and wait for the package-based full-workspace validation check to succeed on the current PR HEAD.
2. Comment exactly `/deploy-preview` on the open PR as an owner, member or collaborator.
   Requests for the same PR are serialized: an active deployment is not cancelled, and the exact-head freshness checks reject stale work.
3. The workspace Preview workflow independently verifies the current PR HEAD and deploys with trusted configuration. The package-app Preview workflow uses `/deploy-app-preview <app>` and delegates to the reusable package-app workflow. It requires successful `Package validation: required tier` and `Package manifest validation` checks for the exact PR HEAD and confirms that the validated base is still current. It builds the prospective merge revision without credentials. The app-scoped deployment job checks out the exact same PR merge revision for the platform CLI, deployment package, provider, app manifest, Wrangler configuration and Worker source. It deploys the inspected build artifact and rechecks PR HEAD/base/merge plus exact-HEAD validation immediately before the credentialed step. Only that deployment step receives Development credentials; app-owned live tests run afterward without credentials while retaining the same concurrency lock. This deliberately gives authorized same-repository PR code access to isolated Development credentials so Preview tests integrated platform/provider/application changes. Never switch this checkout to `main` as a security hardening measure; isolate Development from Production instead. The command posts a success/failure PR comment with the application, source revision, Preview URL (when available), and job outcomes.
4. Verify the PR-specific Preview URL with synthetic, disposable data. Resource and security details are in [PR Preview environment](PREVIEW_ENVIRONMENT.md). The report job requests both `issues: write` and `pull-requests: write` to publish its result comment on the PR. Because the `issue_comment` workflow is loaded from `main`, a run before this PR merges still uses the default-branch permission set; the updated pull-request permission must be verified by a new Preview command after merge.
5. When the PR closes, **Cleanup Preview** checks Cloudflare for the PR-specific Preview and deletes it if present. If the automatic close-event run cannot start or complete, dispatch **Cleanup Preview** manually from the default branch and supply the PR number. This also works for already-merged PRs; cleanup does not depend on PR state or marker labels.

## Production procedure

Production deployment is never automatic.

1. Merge only after the exact PR HEAD has a successful **PR validation** check and branch protection accepts it.
2. After merge, dispatch **Validate workspace** from `main` with `pr_number` blank.
3. Wait for **Main validation** to succeed on the exact current main commit.
4. Dispatch **Deploy production** from `main` and set `confirm_production` to `true`.
5. Production independently checks **Main validation**, checks main freshness before changing Worker secrets and again before deployment, then runs the configured smoke test. GitHub Production environment approvals remain in force.

Package-app Production is separate from the workspace Worker Production workflow. Dispatch **Deploy app production** from `main`, select the application, and set `confirm_production` to `true`. The entry point requires successful **Main validation** and `Package manifest validation` checks for the exact main commit, then calls the shared package-app deployment workflow. The reusable workflow repeats both checks after verifying main freshness. Build, deploy and live-test run in one protected Production job; credentials are mapped only to the deployment step.

Package-app database migrations have separate **Migrate app Preview** and **Migrate app Production** manual entry points. Each fixes its profile (Development or Production) and calls the same reusable migration executor. Select the application and operation, then enter `PLAN` or `MIGRATE` as confirmation. Production applies remain subject to the Production environment's required reviewers. The shared executor rechecks the exact main commit and successful package validation before accessing the selected environment's `DATA_DATABASE_URL`; Production migrations additionally require exact-commit **Main validation**.

## Package application environment configuration

The package-app Preview and Production workflows use the same unprefixed names in separate GitHub Actions environments:

| Setting | Type | Used by |
| --- | --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | Variable | Both |
| `CLOUDFLARE_API_TOKEN` | Secret | Both; use separate least-privilege tokens |
| `SUPABASE_URL` | Variable | Both |
| `SUPABASE_PUBLISHABLE_KEY` | Variable | Both |
| `TURNSTILE_SITE_KEY` | Variable | Both |
| `IDENTITY_HUB_URL` | Variable | Both |
| `IDENTITY_HUB_HOST` | Variable | Both |
| `IDENTITY_COOKIE_DOMAIN` | Variable | Both |
| `IDENTITY_ALLOWED_APP_ORIGINS` | Variable | Both; JSON array |
| `IDENTITY_COOKIE_SECRET` | Secret | Both |
| `TURNSTILE_SECRET_KEY` | Secret | Both |
| `TURNSTILE_SESSION_SECRET` | Secret | Both |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret | Both |

Populate `Development` and `Production` independently. Restrict both environments to deployments from `main`; keep required reviewers on `Production`. The `issue_comment` entry point and reusable workflow are loaded from the default branch as the trusted authorization/control plane, but the Preview deployment job deliberately checks out and executes the exact authorized PR merge revision. This is required to integration-test changes to the platform CLI, deployment package, provider and app configuration together. The deployment step receives Development credentials, so this is an explicit trust decision for authorized same-repository contributors—not a sandbox boundary. Use a separate Development Cloudflare account/token where practical, or a token scoped so it cannot modify Production Workers, secrets, routes or resources. Development Supabase projects, data, service-role keys, Turnstile secrets, cookie secrets, Browser Run bindings and every reachable service must be independent from Production and disposable. Do not put Production credentials in Development or grant Development credentials cross-environment access. A per-application concurrency lock spans deployment and live verification, so another PR cannot replace that app's Preview between the two.

Map the previous repository settings as follows, then remove the old prefixed entries after verifying both environments:

- `DEVELOPMENT_VITE_SUPABASE_URL` → Development `SUPABASE_URL`
- `DEVELOPMENT_VITE_SUPABASE_PUBLISHABLE_KEY` → Development `SUPABASE_PUBLISHABLE_KEY`
- `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY` → Development `TURNSTILE_SITE_KEY`
- `DEVELOPMENT_IDENTITY_COOKIE_SECRET` → Development `IDENTITY_COOKIE_SECRET`
- `DEVELOPMENT_TURNSTILE_SECRET_KEY` → Development `TURNSTILE_SECRET_KEY`
- `DEVELOPMENT_TURNSTILE_SESSION_SECRET` → Development `TURNSTILE_SESSION_SECRET`
- `DEVELOPMENT_SUPABASE_SERVICE_ROLE_KEY` → Development `SUPABASE_SERVICE_ROLE_KEY`
- `PRODUCTION_VITE_SUPABASE_URL` → Production `SUPABASE_URL`
- `PRODUCTION_VITE_SUPABASE_PUBLISHABLE_KEY` → Production `SUPABASE_PUBLISHABLE_KEY`
- `PRODUCTION_VITE_TURNSTILE_SITE_KEY` → Production `TURNSTILE_SITE_KEY`
- `PRODUCTION_IDENTITY_COOKIE_SECRET` → Production `IDENTITY_COOKIE_SECRET`
- `PRODUCTION_TURNSTILE_SECRET_KEY` → Production `TURNSTILE_SECRET_KEY`
- `PRODUCTION_TURNSTILE_SESSION_SECRET` → Production `TURNSTILE_SESSION_SECRET`
- `PRODUCTION_SUPABASE_SERVICE_ROLE_KEY` → Production `SUPABASE_SERVICE_ROLE_KEY`

The former repository-level `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` must be replaced with separate values in each environment. Do not simply duplicate a broad token: scope the Development token to Preview resources and the Production token to Production resources. Set the identity routing values as follows:

| Variable | Development | Production |
| --- | --- | --- |
| `IDENTITY_HUB_URL` | `https://identity-hub-preview.quriospace.workers.dev` | `https://identity-hub.quriospace.workers.dev` |
| `IDENTITY_HUB_HOST` | `identity-hub-preview.quriospace.workers.dev` | `identity-hub.quriospace.workers.dev` |
| `IDENTITY_COOKIE_DOMAIN` | `quriospace.workers.dev` | `quriospace.workers.dev` |
| `IDENTITY_ALLOWED_APP_ORIGINS` | `["https://idea-garden-preview.quriospace.workers.dev"]` | `["https://idea-garden.quriospace.workers.dev"]` |

Keep `PREFERRED_RUNNER` as a repository variable. This PR does not change the workspace-wide Preview, Production, cleanup or migration workflow configuration.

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

A workflow using `issue_comment` must exist on the default branch to receive comment events. The package manifest workflow also needs to be present on the default branch before GitHub can run its `pull_request` trigger. Adding or updating the workflow on `main` does not replay earlier PR synchronize events; the next PR-head update triggers the explicit `opened`, `synchronize`, `reopened` or `ready_for_review` event list. For a controlled pre-merge Preview test, temporarily add only the required Preview entry point, reusable deployment workflow and helper scripts to `main` in a clearly labelled bootstrap commit. Do not reset or force-push `main`. A bootstrap commit advances the PR base: merge that commit into the feature branch without rewriting shared history, resolve any overlap in favor of the complete feature-branch implementation, and verify that GitHub reports the PR mergeable before requesting Preview. The package-app Preview authorization gate requires successful `Package validation: required tier` for the exact current PR HEAD with the current base recorded, successful `Package manifest validation` for that same HEAD, and a clean prospective merge revision. Because the package-platform validation workflow also runs on `main` pushes, a workflow-only bootstrap commit can trigger the automatic job before the package CLI is present on `main`. The workflow detects that bootstrap state and completes the manifest check as neutral with an explicit deferral summary; it does not report a false success or a misleading CLI failure. PR-head validation still requires the package CLI and runs the full manifest, lint and policy suite. If the bootstrap files are also part of the feature PR, do not revert the bootstrap commit after the PR is merged: that would remove the newly merged workflows and scripts. Revert only bootstrap-only changes that are not included in the merged PR. Test Preview only against the intended isolated PR Preview resources. Never test Production deployment or cleanup against live resources without an explicit approved test plan.
