# `cw` CLI reference

The `cw` CLI is the public command interface for workspace, package and application discovery, validation and platform operations. Registry discovery and selector resolution are shared by validation and operational commands.

## Install dependencies

Install the dependency graph from the primary workspace root before running commands:

```sh
npm ci --ignore-scripts --no-audit --no-fund
```

## Command overview

```text
cw apps list [--json] [--output-dir <path>]
cw apps resolve --app <id-or-path> [--require-migrations] [--json] [--output-dir <path>]

cw packages list [--json]
cw packages resolve --package <package-id> [--json]

cw workspaces list [--json]
cw workspaces resolve --workspace <workspace-id> [--json]
cw workspaces prepare

cw validate packages [--package <package-id>] [--workspace <workspace-id>]
  [--tag <tag[,tag...]>] [--all] [--include-dependents] [--env-file <path>]
  [--json] [--result-file <path>] [--output-dir <path>]
cw validate apps [--app <app-id-or-path>] [--workspace <workspace-id>]
  [--tag <tag[,tag...]>] [--all] [--env-file <path>]
  [--json] [--result-file <path>] [--output-dir <path>]
cw validate workspaces [--workspace <workspace-id>]
  [--tag <tag[,tag...]>] [--all] [--env-file <path>]
  [--json] [--result-file <path>] [--output-dir <path>]
cw validate plan [--scope <packages|apps|workspaces>] [--workspace <workspace-id>]
  [--package <package-id>] [--app <app-id-or-path>] [--tag <tag[,tag...]>] [--all] [--json]

cw build [--app <id-or-path> | --all] [--json] [--result-file <path>] [--env-file <path>] [--output-dir <path>]
cw test [--app <id-or-path> | --all] [--json] [--result-file <path>] [--env-file <path>] [--output-dir <path>]
cw test:live --profile <preview|production> [--app <id-or-path>] [--json] [--result-file <path>] [--env-file <path>] [--output-dir <path>]
cw deploy --profile <preview|production> [--app <id-or-path>] [--artifact <path>] [--dry-run] [--json] [--result-file <path>] [--env-file <path>] [--output-dir <path>]
cw migrate <plan|apply> --profile <preview|production> [--app <id-or-path>] [--json] [--result-file <path>] [--env-file <path>] [--output-dir <path>]

cw workflow deploy [--app <id-or-path>] [--profile <preview|production>]
  [--stage <prepare|deploy|verify|all>] [--artifact <path>] [--dry-run]
  [--json] [--result-file <path>] [--env-file <path>] [--output-dir <path>]
cw workflow migrate <plan|apply> [--app <id-or-path>] [--profile <preview|production>]
  [--json] [--result-file <path>] [--env-file <path>] [--output-dir <path>]
```

## Validation scopes and target resolution

Validation has three scopes:

- **Packages** discovers every npm package in the selected workspace, validates its package manifest, and runs its declared required checks.
- **Apps** discovers every application in the selected workspace, validates each application contract, runs the inferred `scripts.test` unit-test check and build, then runs selected app-owned checks.
- **Workspaces** discovers and validates the registered workspace graph, validates each workspace contract, and composes package and app validation for every selected workspace.

For package and app validation, omitting the entity selector means all packages or apps in the selected workspace. The current workspace is selected by default; use `--workspace` to target another registered workspace.

For workspace validation, omitting `--workspace` means every workspace in the registered graph. Supplying it validates only that workspace.

Examples:

```sh
cw validate packages
cw validate packages --package @creator-workspace/platform-registry
cw validate packages --workspace creator-workspace-kit
cw validate apps
cw validate apps --app idea-garden
cw validate apps --workspace creator-workspace-kit
cw validate workspaces
cw validate workspaces --workspace creator-workspace-kit
cw validate plan
cw validate plan --scope apps --tag live,preview
```

Package-targeted validation selects only the requested package by default. Use `--include-dependents` to also validate packages that transitively depend on it. Application and workspace selectors resolve through the same registry used by the operational CLI. A workspace selector matches its root package name, directory name or registered relative path.

## Declaring checks

Packages and applications may declare a flat list in their `package.json`:

```json
{
  "creatorWorkspaceValidation": {
    "checks": [
      { "id": "browser-tests", "script": "test:browser", "required": false, "tags": ["browser"] }
    ]
  }
}
```

Each check points to a script in the same manifest's `scripts` object. A required `unit-tests` check is inferred automatically when `scripts.test` exists; do not declare it again. The platform executes the script and records its result; the package or application owns the command implementation. `required` must be a boolean. Required checks always run. Non-required checks run when all tags declared by the check are included in the selected comma-separated `--tag` set, or when `--all` is supplied. Required checks still run regardless of tags.

Application contract validation, `scripts.test` unit tests and builds are automatic. `creatorWorkspaceApp.tests` declares only profile-specific live-test entry points; local tests use the same inferred check as packages. Applications can declare optional scripts for browser checks, live tests and deployment dry runs. For example:

```sh
cw validate apps --app idea-garden --tag live,preview
cw validate apps --app idea-garden --tag deployment,preview
cw validate workspaces --tag live,preview
cw validate workspaces --all
```

Live and deployment checks are deliberately non-required. They may need an HTTPS deployment URL, profile configuration, provider credentials or other external resources. They are never run by default. `--all` is explicit consent to run every declared check, including those checks.

`cw validate plan` uses the same registry discovery and selection rules but does not execute checks. It reports the selected workspaces, automatic contract/app checks and declared scripts.

Independent checks continue after failures. The result records each check as passed or failed and provides one aggregate status and report. A prerequisite failure should be treated as a failure of that check; validation does not silently claim a complete pass.

## Registry discovery and resolution

Each registry domain supports `list` and `resolve` commands. List commands show every matching entity in the registered graph; resolve commands require an explicit selector and return exactly one entity.

```sh
cw apps list
cw apps resolve --app idea-garden

cw packages list
cw packages resolve --package @creator-workspace/platform-registry

cw workspaces list
cw workspaces resolve --workspace creator-workspace-kit
cw workspaces prepare
```

Application selectors can be IDs or paths relative to a registered workspace. Duplicate application IDs across registered workspaces are rejected. Package selectors use the npm package name. Workspace selectors accept the workspace package name, directory name or registered relative path.

## Registering additional workspaces

A workspace declares configuration in the `creatorWorkspace` property of its root `package.json`. The object requires `contractVersion: 1`; additional workspace paths are relative to the declaring workspace. Each registered workspace uses its own `applications.roots` setting, or the default `packages/apps` and `apps` roots when omitted. Workspace declarations are followed transitively, with repeated roots and cycles deduplicated.

A standalone workspace can register another workspace:

```json
{
  "creatorWorkspace": {
    "contractVersion": 1,
    "workspaces": ["../creator-workspace"]
  }
}
```

The registry owns workspace graph discovery, validation and selector resolution. It does not merge npm installation boundaries or dependency graphs. Every workspace retains its own package and application discovery scope.

## Optional run output

Pass `--output-dir <path>` to a supported command, or set `CW_OUTPUT_DIR`, to persist a complete run under `.output/runs/`. When enabled, storage failures are command failures. Captured events, results and stdout/stderr are redacted; treat them as operational data and review before sharing.

## Project commands

```sh
npm test
npm run validate:workspace
npm run cw:apps:list
npm run cw:apps:resolve -- --app idea-garden
npm run cw:packages:list
npm run cw:packages:resolve -- --package @creator-workspace/platform-registry
npm run cw:workspaces:list
npm run cw:workspaces:resolve -- --workspace creator-workspace-kit
npm run cw:validate:packages
npm run cw:validate:apps
npm run cw:validate:workspaces
npm run cw:validate:plan
npm run cw:validate
npm run cw:validate -- --workspace creator-workspace-kit
npm run cw:workspaces:prepare
npm run cw:workflow -- deploy --app idea-garden --profile preview
npm run deploy:idea-garden
npm run deploy:idea-garden:dry-run
```

The root `npm run validate:workspace` runs repository integration tests and then delegates to `cw validate workspaces`. It writes a combined JSON summary and Markdown report under `.output/workspace-runs/`. The platform CLI owns registry discovery, validation execution and check-level reporting; the root script remains a thin orchestrator.
