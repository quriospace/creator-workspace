# GitHub workflow operations

This is the single operational reference for repository GitHub Actions. Other governance documents link here rather than repeating workflow triggers, validation rules, runner selection or operating procedures.

## Workflow inventory

| File | Display name | Trigger | Responsibility |
| --- | --- | --- | --- |
| `.github/workflows/validate-workspace.yml` | Validate workspace | Authorized `/validate-workspace` PR comment; manual `workflow_dispatch` for main validation (or compatibility PR dispatch) | Validate the exact PR HEAD or current `main` commit. |
| `.github/workflows/deploy-preview.yml` | Deploy preview | Authorized `/deploy-preview` PR comment | Legacy workspace Preview workflow; not the package application path. |
| `.github/workflows/deploy-app-preview.yml` | Deploy app preview | Authorized `/deploy-app-preview packages/apps/<app>` PR comment | Require exact PR and package validation, then deploy to the selected app's Development Preview Worker. |
| `.github/workflows/deploy-production.yml` | Deploy production | Manual `workflow_dispatch` only | Require app selection, explicit confirmation and exact Main validation, then deploy the selected package to Production. |
| `.github/workflows/cleanup-preview.yml` | Cleanup Preview | Automatic `pull_request_target` closed event; manual `workflow_dispatch` with a PR number | Clean up only legacy workspace PR Previews; package app Preview Workers are shared and persistent. |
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

## Package application Preview procedure

1. Comment exactly `/validate-workspace` and wait for **PR validation** and **package-contracts** to pass on the exact PR HEAD.
2. Comment `/deploy-app-preview packages/apps/idea-garden` or `/deploy-app-preview packages/apps/identity-hub`.
3. The workflow checks the validated HEAD/base and prospective merge commit again. The test job runs PR code without deployment credentials and uploads the built artifact. The deployment job checks out the validated base for trusted platform/provider code, installs PR dependencies with lifecycle scripts disabled and no deployment credentials, validates the PR manifest and Preview config against a fixed app policy, then downloads the tested artifact. Its final step rechecks PR HEAD/base/merge and the latest required checks immediately before artifact deployment; no PR lifecycle hook or PR provider implementation executes in the credentialed job.
4. Preview uses `wrangler.preview.jsonc`: `identity-hub-preview` and `idea-garden-preview`. Idea Garden binds to Identity Hub Preview and Development Supabase/Turnstile. AI is enabled only in the authenticated Development Preview.
5. These are shared app-level Preview Workers, not per-PR Workers. Deployments are globally serialized because Idea Garden depends on the shared Identity Hub Preview. They are not deleted when an individual PR closes.

The legacy `/deploy-preview` workflow remains for the workspace Preview path; it is not used for package apps.

## Preview procedure

1. Comment exactly `/validate-workspace` and wait for **PR validation** to succeed on the current PR HEAD.
2. Comment exactly `/deploy-preview` on the open PR as an owner, member or collaborator.
   Requests for the same PR are serialized: an active deployment is not cancelled, and the exact-head freshness checks reject stale work.
3. Preview independently verifies the current PR HEAD's latest successful check before building. It builds the prospective merge commit and deploys with trusted configuration; PR-controlled build code does not receive Cloudflare deployment credentials.
4. Verify the PR-specific Preview URL with synthetic, disposable data. Resource and security details are in [PR Preview environment](PREVIEW_ENVIRONMENT.md).
5. When the PR closes, **Cleanup Preview** checks Cloudflare for the PR-specific Preview and deletes it if present. If the automatic close-event run cannot start or complete, dispatch **Cleanup Preview** manually from the default branch and supply the PR number. This also works for already-merged PRs; cleanup does not depend on PR state or marker labels.

## Production procedure

Production deployment is never automatic.

1. Merge only after the exact PR HEAD has a successful **PR validation** check and branch protection accepts it.
2. After merge, dispatch **Validate workspace** from `main` with `pr_number` blank.
3. Wait for **Main validation** to succeed on the exact current main commit.
4. Dispatch **Deploy production** from `main`, select `identity-hub` or `idea-garden`, and set `confirm_production` to `true`.
5. Production builds/tests the selected app from the exact Main SHA without deployment credentials and uploads that artifact. The credentialed job requires the Production environment, installs the selected app dependencies, downloads the tested artifact, then rechecks the latest Main validation and current main SHA in the same deployment step immediately before artifact deployment through trusted platform/provider code. Idea Garden also requires a healthy Production Identity Hub.
6. Production always sets `AI_ENABLED=false`. Database migrations remain a separate, explicitly confirmed operation through **Migrate application database**. GitHub Production environment approvals remain in force. Configure `PRODUCTION_IDENTITY_COOKIE_SECRET` for Identity Hub and `PRODUCTION_SUPABASE_SERVICE_ROLE_KEY` for Idea Garden in the Production environment; the workflow fails closed when either selected app's required secret is missing.

## Preview cleanup and release tags

Package Preview Workers are stable app-level Development targets and are intentionally not deleted on PR close; the next serialized deployment replaces their code. **Cleanup Preview** remains a standalone legacy workspace workflow. It runs automatically whenever a PR closes and also supports manual dispatch with a PR number. The workflow checks the actual Cloudflare Preview named `pr-<number>` by attempting an idempotent delete: an existing Preview is removed, while an already-absent Preview is treated as a successful no-op. PR open/merged state and marker labels do not gate cleanup. The workflow removes stale Preview marker labels after the Cloudflare check.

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
