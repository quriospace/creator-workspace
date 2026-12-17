# GitHub workflow operations

This is the single operational reference for repository GitHub Actions. Other governance documents link here rather than repeating workflow triggers, validation rules, runner selection or operating procedures.

## Workflow inventory

| File | Display name | Trigger | Responsibility |
| --- | --- | --- | --- |
| `.github/workflows/validate-workspace.yml` | Validate workspace | Authorized `/validate-workspace` PR comment; manual `workflow_dispatch` for main validation (or compatibility PR dispatch) | Validate the exact PR HEAD or current `main` commit. |
| `.github/workflows/deploy-preview.yml` | Deploy preview | Authorized `/preview <project-id>` PR comment | Require PR validation for the exact current PR HEAD, build only the selected project and its pinned capability closure into `_output/deployment/<project-id>`, deploy its isolated Worker and run smoke tests. |
| `.github/workflows/deploy-production.yml` | Deploy production | Manual `workflow_dispatch` only | Require confirmation and Main validation for the exact current `main` SHA, then deploy through the Production environment. |
| `.github/workflows/cleanup-preview.yml` | Cleanup previews | Automatic `pull_request_target` closed event; manual `workflow_dispatch` with a PR number and optional legacy cleanup | Delete only project Preview Workers with a matching GitHub deployment ownership record; optionally delete the legacy PR-wide Preview Worker on an explicit one-time dispatch. |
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
2. Comment exactly `/preview <project-id>` on the open PR as an owner, member or collaborator.
   All Preview deployments and cleanup operations share one concurrency group: an active operation is not cancelled, and the exact-head freshness checks reject stale work.
3. Preview independently verifies the current PR HEAD's latest successful check before building. It builds the prospective merge commit for the selected project and its pinned capability closure, then deploys the standalone Worker artifact with trusted configuration; PR-controlled build code does not receive Cloudflare deployment credentials.
4. Verify the selected project's isolated Preview URL with synthetic, disposable data. Resource and security details are in [PR Preview environment](PREVIEW_ENVIRONMENT.md).
5. When the PR closes, **Cleanup previews** reads explicit GitHub deployment ownership records for that PR and deletes only the matching project Preview Workers. Comments are not used as proof of ownership. If the automatic close-event run cannot start or complete, dispatch **Cleanup previews** manually from the default branch and supply the PR number. For a one-time migration, set `cleanup_legacy_worker` to `true` only after confirming the old PR-wide Preview namespace is no longer needed; the default is false.

## Production procedure

Production deployment is never automatic.

1. Merge only after the exact PR HEAD has a successful **PR validation** check and branch protection accepts it.
2. After merge, dispatch **Validate workspace** from `main` with `pr_number` blank.
3. Wait for **Main validation** to succeed on the exact current main commit.
4. Dispatch **Deploy production** from `main` and set `confirm_production` to `true`.
5. Production independently checks **Main validation**, verifies the selected project's required secrets and checks main freshness before changing Worker secrets and again immediately before deployment, then runs the configured smoke test. GitHub Production environment approvals remain in force.

## Preview cleanup and release tags

**Cleanup previews** is a standalone workflow. It runs automatically whenever a PR closes and also supports manual dispatch with a PR number. It derives project identities from explicit GitHub deployment records created by the trusted Preview deploy workflow, and verifies repository, PR, project and Worker identity before deletion. It does not infer ownership from PR comments. The optional `cleanup_legacy_worker` dispatch input provides a one-time path for the old PR-wide `pr-<PR_NUMBER>` Preview; it is off by default and should be enabled only for a confirmed migration cleanup.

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
