# GitHub command workflows

## Ownership and execution model

The trigger workflow and the two reusable command workflows retain distinct responsibilities:

- `.github/workflows/run-command.yml` handles PR-comment and manual-dispatch triggers, routes the exact supported command prefixes, and publishes PR-comment results.
- `.github/workflows/run-cw-command.yml` owns the Creator Workspace command lifecycle, its GitHub Environment selection, explicit deployment credential mapping, runner selection and report artifact transfer.
- `.github/workflows/run-npm-command.yml` owns declared root npm execution and its credential-free execution job. It has no GitHub Environment or deployment secrets.
- Shared composite actions provide implementation reuse without moving workflow orchestration: `resolve-command` owns common authorization/source resolution and delegates CW/npm command parsing to separate modules; `run-command` is a thin dispatcher to separate CW and npm execution modules; `create-report` validates and renders the common result envelope.

The npm workflow adapter in `.github/actions/run-command/npm.mjs` validates declared root npm commands, executes without a shell, and writes the canonical result envelope. Local npm scripts use the standard npm interface. CW remains delegated to its CLI, which owns CW preparation, execution and observability diagnostics. Diagnostics are therefore capability-specific: CW reports verification outcomes; npm reports diagnostics as not applicable rather than imitating CW diagnostics.

## Trusted workflow revisions and authorization

For PR-comment commands, GitHub loads the trigger workflow and reusable workflows from the repository's default branch. The shared resolver validates that the commenter is an owner, member or collaborator and that the PR head repository is the same repository. It resolves the exact PR head SHA. The caller source is checked out separately with `persist-credentials: false` and transferred to the execution job as an artifact. PR source is never used as workflow or action definitions.

Manual dispatch is restricted to `main`. The trigger workflow routes only commands beginning with `cw ` or `npm run `. Standalone callers may invoke either reusable workflow at `@main`; callers that want PR comments must provide a publisher job with `pull-requests: write`. The CW reusable workflow declares its six deployment credentials as named `workflow_call.secrets` inputs. Callers pass them explicitly by name; do not use `secrets: inherit`. The npm reusable workflow does not receive deployment secrets.

## Job and credential boundaries

Each reusable workflow retains its own resolve and execute jobs:

1. **Resolve** — has `contents: read` and `pull-requests: read`. The shared resolver validates PR-comment authorization and resolves the exact caller revision. The caller source is checked out with `persist-credentials: false` and transferred as a short-lived artifact.
2. **Execute** — receives the caller source artifact and runs the trusted workspace-preparation action before invoking the shared command runner. The execution job has `permissions: {}`; no GitHub token or private checkout credential is passed to PR-controlled code.

The CW reusable workflow enforces its command-family boundary in the resolve job: only a resolved `cw` command may proceed to source checkout and the credential-bearing execution job. An `npm` command is rejected before any deployment Environment is selected or secrets are mapped. The separate npm reusable workflow is the only supported path for root npm scripts.

The CW execution job retains the configured preferred runner, concurrency group and Development/Production Environment selection. It maps Environment variables and the six deployment secrets explicitly into the command execution step after Environment protection is satisfied. Preparation and diagnostics subprocesses receive only the CLI's explicit runtime environment allowlist; environment-file values and workflow secrets do not cross that boundary. The operational command retains its required environment. PR-controlled code can access execution credentials after Environment approval; approval is a credential-release boundary, not a code sandbox.

The npm execution job remains on `ubuntu-latest`, has no Environment and receives no deployment credentials. The shared runner verifies the requested script name against the caller root `package.json` before invoking `npm run <name>` with an argument array and no shell. This constrains the workflow interface; it does not make caller-controlled scripts safe to run with credentials.

## Source and artifact handling

Each workflow checks out the exact resolved caller SHA and transfers source without its `.git` directory. The execution job downloads that artifact, prepares the registered workspace graph and invokes the shared command runner. The platform workspaces package owns manifest interpretation, graph traversal, path/source validation, remote Git cloning, pinned revision verification and independent dependency installation.

The preparation action implementation is loaded from trusted `main`, but the platform CLI it bootstraps is selected from the workspace graph. For a standalone caller, the action clones Creator Workspace `main`; when the caller itself is the Creator Workspace repository, the primary checkout is also the platform root. In that self-hosted case the CLI source is the exact caller revision, not an independently pinned `main` copy. This is an intentional source-provenance distinction: workflow and composite-action definitions remain trusted `main`, while the requested command executes against caller source. The CW Environment approval remains the credential-release boundary; it is not a sandbox for PR-controlled code.

The one-day source artifact is required to transfer the exact checked-out caller revision from the read-only resolve job into the execution job, which has `permissions: {}` and receives no checkout credential. It is not a diagnostic upload; one day is the minimum intentional retention for this handoff. Command output stays on the execution runner: CW verifies its local observability output, and the runner prints redacted operation-failure diagnostics directly into the job log. The full `.output/` tree is not uploaded. The small command report is passed to the trigger workflow as a reusable-workflow output, so no report artifact is retained. The source-transfer artifact is the only artifact created by these workflows.

The diagnostics integration test uses a lightweight inventory command (`cw packages list`) to exercise command output capture and verification without recursively invoking package validation. Workspace validation remains the single owner of root, package and application test execution; diagnostics verification checks the captured output and does not rerun validation.

The command producers own result meaning and presentation. Both CW and npm commands produce the same versioned envelope: `schemaVersion`, exact `command`, `status`, presentation-ready `summary` lines and optional structured `data`. The CW CLI validates its raw command result before writing the envelope, including on command failure; a missing, malformed or status-less result fails the lifecycle instead of being treated as success. The npm adapter allows scripts that do not write a raw result file, but when a file is produced it must contain an object with a status; only `success` is accepted as successful, while `failure` and every unknown status fail the command. The GitHub CW adapter translates the CLI's lifecycle outcomes into `GITHUB_OUTPUT`; the platform CLI does not depend on GitHub's output protocol. Deployment URLs belong in the producer's summary, so they appear unchanged in both the Actions summary and PR comment. GitHub validates the common envelope and renders its summary without inspecting command type, validation fields or deployment-result shapes. It adds only execution metadata (revision, lifecycle outcomes and workflow URL). Detailed failure causes remain in the execution job log rather than a separate output artifact. The PR publisher remains in the trigger workflow and only that job receives `pull-requests: write`.

## Private repository transition

When Creator Workspace and standalone workspaces become private:

1. Allow the standalone caller repository under Creator Workspace → Settings → Actions → General → Access.
2. Ensure the organization Actions policy permits reusable workflows/actions from the selected repositories.
3. Add a narrowly scoped private-repository checkout credential for the trusted source-checkout step. Prefer a GitHub App installation token with read-only Contents permission, installed only on required workspace repositories.
4. Keep that credential in the resolver job and out of the execution jobs. If the registered workspace graph also becomes private, move authenticated workspace checkout into a trusted job or use a separate narrowly scoped checkout design; do not pass its credential to PR-controlled execution.

Reusable-workflow access and private Git checkout access are separate permissions.

## Naming conventions

Workflow-call inputs and composite-action inputs/outputs use kebab-case (for example, `pr-number` and `comment-author-association`). GitHub step/job output references with hyphens use bracket notation. Values mapped into process environments use `UPPER_SNAKE_CASE`; JavaScript implementation variables use camelCase. Keep these as explicit boundary conversions.
