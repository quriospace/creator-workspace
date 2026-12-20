# GitHub workflow operations

This is the single operational reference for repository GitHub Actions. Other governance documents link here rather than repeating workflow triggers, validation rules, runner selection or operating procedures.

## Browser MCP deployment

Browser MCP is an independent developer tool and has two Development deployment entry points:

| Workflow | Trigger | Source and purpose |
| --- | --- | --- |
| **Deploy Browser MCP Development** (`.github/workflows/deploy-browser-mcp.yml`) | Manual dispatch from `main`, with `confirm_development=true` | Builds and deploys the current `main` package to the stable shared Worker. |
| **Deploy browser MCP Preview** (`.github/workflows/deploy-browser-mcp-preview.yml`) | Authorized `/deploy-browser-mcp-preview` PR comment | Builds the exact PR merge revision and deploys a dedicated Worker and OAuth KV namespace. |
| **Cleanup browser MCP Preview** (`.github/workflows/cleanup-browser-mcp-preview.yml`) | Automatic PR-close event | Deletes that PR's Worker and OAuth KV namespace. |

Both deployment workflows use the same `Development` GitHub Environment and require `BROWSER_MCP_ALLOWED_DOMAINS`. Set it in **Settings → Environments → Development → Environment variables** as a comma-separated list of exact DNS hostnames, for example `staging.example.com,app.example.test`. Do not include schemes, ports, paths, wildcards, IP addresses or single-label hosts. Subdomains must be listed separately. An empty or invalid list blocks deployment and Worker startup. The Worker passes these hostnames to Playwright MCP's network `allowedOrigins` request interception and blocks service workers; browser requests to other hosts are aborted.

The shared Worker is named `creator-workspace-browser-mcp` and uses a persistent OAuth KV namespace. PR workers and namespaces are isolated by PR number and are removed on PR close. Both modes use Development Browser Run, Turnstile and OAuth passphrase configuration. No Production Browser MCP deployment exists. See [Browser MCP developer service](BROWSER_EXECUTION_DIRECTION.md).

Required Development environment configuration:
- Variable: `CLOUDFLARE_ACCOUNT_ID`
- Variable: `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY`
- Variable: `BROWSER_MCP_ALLOWED_DOMAINS`
- Secret: `CLOUDFLARE_API_TOKEN` (least privilege for Development resources only)
- Secret: `DEVELOPMENT_TURNSTILE_SECRET_KEY`
- Secret: `DEVELOPMENT_MCP_OAUTH_PASSPHRASE` (at least 32 characters)

The build, package tests and bundle build run without Cloudflare credentials. Only the deployment job enters the Development environment and receives secrets. The shared service deployment is serialized globally; PR deployments and cleanup are serialized per PR. Never place Production credentials or data in Development. Use synthetic, disposable browser content only.

## Workflow inventory

| File | Display name | Trigger | Responsibility |
| --- | --- | --- | --- |
| `.github/workflows/validate-workspace.yml` | Validate workspace | Authorized `/validate-workspace` PR comment; manual `workflow_dispatch` for main validation (or compatibility PR dispatch) | Validate the exact PR HEAD or current `main` commit. |
| `.github/workflows/deploy-preview.yml` | Deploy preview | Authorized `/deploy-preview` PR comment | Require PR validation for the exact current PR HEAD, build the prospective merge commit, deploy an isolated Preview and run smoke tests. |
| `.github/workflows/deploy-app-preview.yml` | Deploy app preview | Authorized command `/deploy-app-preview <app>` | Authorize and deploy the exact PR revision through the shared package-app workflow, then post a success/failure summary on the PR. |
| `.github/workflows/deploy-app.yml` | Deploy package application | Reusable `workflow_call` only | Shared Preview/Production executor; Preview builds, deploys and live-tests the same authorized PR merge revision using isolated Development credentials; Production requires exact Main and package validation. |
| `.github/workflows/deploy-app-production.yml` | Deploy app production | Manual `workflow_dispatch` only | Require confirmation plus exact-commit Main validation and package-contracts before calling the shared package-app deployment workflow. |
| `.github/workflows/migrate-app.yml` | Migrate app database | Reusable `workflow_call` only | Serialize migrations per environment; require package validation, and require Main validation for Production. |

Validation and Preview deployment require explicit commands; Production deployment requires manual dispatch. Preview cleanup runs automatically when a PR closes.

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

## Package application deployment

Package-app Preview uses `/deploy-app-preview <app>` and requires successful `PR validation` and `package-contracts` checks for the exact PR HEAD and current base. It builds the prospective merge revision without credentials, then checks out the exact same revision for platform/provider/application deployment code. Only the deployment step receives isolated Development credentials; app-owned live tests run afterward without credentials while retaining the same concurrency lock. This deliberately tests integrated platform and application changes. Never switch this checkout to `main` as a security hardening measure; isolate Development from Production instead.

Package-app Production is manual, requires explicit confirmation, exact Main validation and package-contracts for the current main commit, and uses the protected Production environment. Database migrations remain explicit plan/apply operations.

## Runner selection

Every job uses `${{ vars.PREFERRED_RUNNER || 'ubuntu-latest' }}`. A self-hosted runner must be isolated, least-privilege and clean between jobs. Do not use a personal workstation or persistent runner with access to personal files, credentials or sensitive internal networks.
