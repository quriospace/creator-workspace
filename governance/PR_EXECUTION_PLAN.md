# Pull Request Execution Plan

Status: proposed execution plan; no merges, deployments, migrations, branch rewrites or implementation changes are authorized by this document.

This plan is the source of truth for the current legacy-retirement and package-platform PR sequence. Update the PR descriptions and this document together whenever scope or status changes.

## Objectives

1. Retire the old project/workspace architecture so future reviews use the package-based architecture as the baseline.
2. Keep platform execution and GitHub workflow architecture separate from Browser MCP product/package work.
3. Avoid mixing legacy workflow files with package workflow files when reviewing or implementing changes.
4. Keep every PR narrowly scoped, with an accurate title, a complete description, and a status checklist.
5. Use one consolidated commit per agreed implementation task/PR. Do not create incremental commits or amend a pushed consolidated commit.
6. Never merge a PR, deploy to Production, or run a Production migration without explicit approval.

## Current PR assessment

### PR #68 — legacy workspace retirement

PR: https://github.com/quriospace/creator-workspace-kit/pull/68  
Branch: `refactor/retire-legacy-workspace-architecture`  
Reviewed head: `af345ba6b8cee7c32765c4139074b11c3e7dacaf`

Scope present in the current diff:
- Removes the root portfolio Worker and Home project.
- Removes the legacy project/capability registries, project copies, workspace assembly/build scripts, root Worker configuration and legacy Supabase workspace schema.
- Removes legacy project-level Preview, Production, cleanup, release-tag and workspace-validation workflows.
- Removes legacy project/backend/release tests and the old path-based validation detector.
- Moves the local PR-change helper under `tools/local/git`.
- Updates contributor, consumer, architecture and operations documentation.
- Removes the old root Browser MCP implementation and its legacy Preview workflow.
- Keeps the package application deployment/migration workflows and the existing package validation workflow.

Observed validation:
- [x] The available package-platform validation run for the reviewed head succeeded: [run #50589636375](https://github.com/quriospace/creator-workspace-kit/actions/runs/50589636375).
- [x] The diff is predominantly retirement of the old workspace/project architecture.
- [ ] The branch is one commit behind `main`; reconcile it without rewriting shared history and re-check mergeability.
- [ ] Run the final retained-reference audit after the merge base is current.
- [ ] Verify the retained package workflows and docs do not refer to removed project/workspace paths.
- [ ] Resolve the Browser MCP transition dependency described below.
- [ ] Re-run all relevant validation on the final PR head.
- [ ] No merge, Production deployment or migration has been performed.

### PR #67 — package platform, workflows and Browser MCP

PR: https://github.com/quriospace/creator-workspace-kit/pull/67  
Branch: `fix/package-preview-trust-and-concurrency`  
Previously reviewed head: `9128bedf9468e1da41c45bf201f37229c677c9ca`

The current PR is too broad for a clean review. It combines:
- Platform CLI and orchestration changes.
- Package registry and validation changes.
- GitHub validation and deployment workflow changes.
- Browser MCP package, tests, deployment and Preview lifecycle.
- Additional package/application and documentation changes.

The existing branch also contains substantial history (104 commits ahead and one behind the current main comparison at the time of review). Do not force-push or rewrite that shared branch to manufacture a split.

Proposed outcome:
- Replace the oversized PR with two focused PRs created from the post-#68 clean baseline.
- Keep #67 as the historical source/reference while the focused PRs are prepared.
- Once both replacement PRs are open and their contents are verified, close #67 as superseded with links to the replacements. Do not merge #67 as-is.
- Preserve the work that belongs in each slice; do not blindly cherry-pick or discard files based only on directory names.

## Important dependency and recommended adjustment

The current #68 diff deletes the legacy root Browser MCP implementation and legacy Preview workflow. The replacement Browser MCP package and its deployment lifecycle currently exist only in #67.

The Browser MCP workflows in #67 also expect the newer package-validation check names (including `Package validation: required tier` and `Package manifest validation`). Therefore the Browser MCP slice is not completely independent of the platform/workflow changes as currently implemented.

Merging #68 exactly as it stands would remove the legacy Browser MCP source and Preview workflow before the replacement package is merged. This does not itself delete an already-deployed Cloudflare resource, but it would leave the old service without its repository source and deployment/cleanup workflow until the replacement lands. That is an avoidable operational gap.

**Recommended sequence to meet the goal of merging #68 first safely:**
1. Adjust #68 so that the legacy Browser MCP source and its legacy Preview workflow are temporarily retained. Defer their removal to the dedicated Browser MCP replacement PR, where replacement and retirement can happen together.
2. Keep the rest of #68 focused on retiring the legacy workspace/project system. Reconcile its branch with current `main`, complete the reference audit, and rerun validation.
3. Review and merge #68 only after explicit approval. This gives subsequent work a package-only application/workspace baseline, with Browser MCP as the one explicitly documented temporary exception.
4. Build the platform/workflow PR from the new `main`. It owns generic platform execution, CLI command parsing, operation/environment/result contracts, validation orchestration, and the generic GitHub command adapter. It must not include Browser MCP product implementation.
5. Build the Browser MCP PR from the platform/workflow baseline. It owns the standalone Browser MCP package, package-specific tests/build, service configuration and deployment integration, and removal of the retained legacy Browser MCP implementation/workflow. It consumes the generic platform/workflow contracts rather than introducing another bespoke GitHub command path.
6. Validate each focused PR independently and update this plan and the PR descriptions as work progresses.

Alternative if retaining the legacy Browser MCP temporarily is not acceptable: extract and complete the Browser MCP replacement first, including compatibility with the currently merged validation workflow, then merge #68. Do not merge #68 as-is without explicitly accepting the temporary source/workflow gap.

## Target PR boundaries and metadata

### Legacy retirement PR (existing #68)

Suggested title: `refactor: retire legacy workspace architecture`

Description should cover only:
- Removal of root project/workspace architecture and legacy runtime.
- Removal of legacy project/capability copies, registries, scripts, schemas and tests.
- Removal of legacy project-level workflows.
- Documentation and local tooling updates.
- Explicitly list any temporary Browser MCP legacy exception if the recommended adjustment is accepted.

Checklist must distinguish:
- Code retirement complete.
- Retained-reference audit complete.
- Package workflow validation complete.
- Browser MCP retirement deferred or completed.
- Production resources untouched.
- Merge approval pending.

### Platform and workflow PR (new focused PR)

Suggested title: `feat(platform): centralize command execution and GitHub workflows`

Owns:
- A reusable `cw` CLI command contract for local, GitHub Actions and other CI surfaces.
- Central command parsing, validation policy, environment requirement resolution, execution lifecycle and structured results.
- Consistent operation lifecycle across validation, build, test, deploy and migration operations.
- A thin GitHub adapter that qualifies a `cw` request, selects Development for PR comments and Production for manual main-branch dispatch, supplies the selected environment's variables, invokes the CLI, and reports its result.
- Exactly two canonical validation check names: `Workspace validation` and `Package validation: <package-id>`.
- The agreed validation parameters: scope defaults to `all`, group defaults to `all`, skip-dependents defaults to `false`; all are independently composable.
- Generic workflow simplification, with no Browser MCP-specific workflow implementation.

Checklist must include CLI behavior, environment contracts, deterministic output, command adapter, check names, local/CI parity, tests, docs, and any E2E deployment checks that are actually performed. Do not mark deployment E2E complete unless run and verified.

### Browser MCP PR (new focused PR)

Suggested title: `feat(browser-mcp): add standalone package and deployment lifecycle`

Owns:
- The standalone `packages/tools/browser-mcp` package and its manifest.
- Browser MCP source, build, package tests, runtime configuration and service-specific behavior.
- Browser MCP Preview/Development lifecycle integrated with the generic platform/workflow contract.
- Removal of the legacy root Browser MCP implementation and its legacy workflow, if retained temporarily by #68.
- Browser MCP-specific documentation and validation declarations.

Checklist must distinguish package tests/build from actual deployed Preview smoke/E2E validation. Do not claim Browser MCP deployment E2E is complete until the package has been deployed and its live behavior verified.

### Existing PR #67

After the two focused replacement PRs are created:
- [ ] Replace its description with a short superseded notice linking to the platform/workflow and Browser MCP PRs.
- [ ] Confirm every intended change from #67 is represented in one of the two replacement PRs.
- [ ] Close #67 as superseded only after the replacements are open and their file scopes are verified.
- [ ] Do not merge #67.

## Platform and GitHub workflow design already agreed

The platform owns command semantics and execution. GitHub is an adapter, not a second command interpreter.

### PR comment execution
1. GitHub qualifies a comment as a `cw` command and applies event-level authorization.
2. The workflow provides the Development environment variables/secrets.
3. The workflow passes the command to the package CLI without reimplementing its arguments.
4. The CLI resolves required environment variables from operation declarations, validates presence/format, executes and returns a deterministic structured result.
5. GitHub posts the CLI result. It includes the starting PR HEAD and may add whether the PR HEAD changed during execution; a changed HEAD does not cancel or invalidate the completed operation by itself.
6. PR execution uses the full PR code. Development credentials must remain least-privilege and safe for PR-controlled code; a GitHub environment is an access boundary, not a sandbox.

### Manual execution
1. Manual dispatch is accepted only from `main`.
2. The workflow provides Production environment variables/secrets.
3. It passes the command to the same package CLI and reports the result.
4. Production environment approvals remain a GitHub control. No Production deployment or migration is performed without explicit approval.

### Workflow count target
- One generic `cw-command.yml` adapter for PR comments and manual main-branch commands.
- Keep release-tag reconciliation separate only if it remains a repository-level GitHub governance operation that the platform CLI does not own.
- Do not retain bespoke per-operation workflow wrappers once their behavior is fully represented by the generic command contract.
- Cleanup should use the generic command adapter when the platform operation exists and the required GitHub event/permissions fit; otherwise document the specific reason for a separate adapter.

## Commit and collaboration rules

- One agreed implementation task / focused PR = one consolidated commit by default.
- Do not create file-by-file or incremental commits.
- Never amend a pushed consolidated commit.
- Do not force-push, rewrite shared history, or replace an existing branch without explicit approval.
- Preserve contributor commits and review history.
- Update the relevant PR title, description and status checklist in the same consolidated work as the implementation/documentation changes.
- Verify exact-head GitHub checks and logs. Report unverified items as pending.
- No PR merge, Production deployment or migration without explicit approval.

## Current status

- [x] Reviewed the current #68 and #67 PR descriptions, changed-file scopes, branch comparisons and available validation state.
- [x] Identified the Browser MCP transition dependency and the overlapping legacy workflow paths.
- [x] Recorded the proposed PR split and execution sequence.
- [ ] Confirm the proposed temporary Browser MCP exception in #68, or choose the alternative Browser MCP-first sequence.
- [ ] Update #68 scope/title/description and complete its final audit.
- [ ] Obtain explicit approval before merging #68.
- [ ] Create and complete the focused platform/workflow PR.
- [ ] Create and complete the focused Browser MCP PR.
- [ ] Close #67 as superseded after replacement PR scopes are verified.
