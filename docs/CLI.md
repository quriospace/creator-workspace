# `cw` CLI reference

The `cw` CLI is the public command interface for workspace, package and application discovery, validation and platform operations. Registry discovery and selector resolution are shared by validation and operational commands.

## Install dependencies

Install the dependency graph from the primary workspace root before running commands:

```sh
npm ci --ignore-scripts --no-audit --no-fund
```

## Command overview

The following options are global to the CLI and may appear before the command or after any command and mode:

```text
[--env-file <path> | --env-file-if-present <path>]
[--output-dir <path>] [--result-file <path>]
```

- `--env-file` loads a required environment file; a missing file is an error.
- `--env-file-if-present` loads the selected file when present and ignores only a missing-file error.
- `--output-dir` selects the command observability directory; `.output` is the default. The `diagnostics verify` command reads an existing capture directory and is intentionally not captured into that same directory.
- `--result-file` writes the command's structured result when that command produces one.

The root `cw` npm script is intentionally a pass-through to the platform CLI. Use the same options through `npm run cw --` or invoke the `cw` executable directly:

```sh
npm run cw -- --env-file-if-present .env.preview workflow deploy --app idea-garden --profile preview
npm run cw -- apps list --output-dir .output --result-file .output/apps.json
cw --output-dir .output validate workspaces
```

Command-specific options are:

```text
cw inspect [--output-dir <path>] [--port <port>]
cw apps list [--json]
cw apps resolve --app <app-id|npm-package-name|path> [--require-migrations] [--json]

cw packages list [--json]
cw packages resolve --package <package-name|unscoped-name> [--json]

cw workspaces list [--json]
cw workspaces resolve --workspace <workspace-id> [--json]
cw workspaces prepare
cw clean

cw validate packages [--package <package-name|unscoped-name>] [--workspace <workspace-id>]
  [--tag <tag[,tag...]>] [--all] [--json]
cw validate apps [--app <app-id|npm-package-name|path>] [--workspace <workspace-id>]
  [--tag <tag[,tag...]>] [--all] [--json]
cw validate workspaces [--workspace <workspace-id>]
  [--tag <tag[,tag...]>] [--all] [--json] [--raw-output]
cw validate plan [--scope <packages|apps|workspaces>] [--workspace <workspace-id>]
  [--package <package-id>] [--app <app-id-or-path>] [--tag <tag[,tag...]>] [--all] [--json]

cw build [--app <id-or-path> | --all] [--json]
cw test [--app <id-or-path> | --all] [--json]
cw test:live --profile <preview|production> [--app <id-or-path>] [--json]
cw deploy --profile <preview|production> [--app <id-or-path>] [--artifact <path>] [--dry-run] [--json]
cw migrate <plan|apply> --profile <preview|production> [--app <id-or-path>] [--json]

cw workflow deploy [--app <id-or-path>] [--profile <preview|production>]
  [--stage <prepare|deploy|verify|all>] [--artifact <path>] [--dry-run] [--json]
cw workflow migrate <plan|apply> [--app <id-or-path>] [--profile <preview|production>] [--json]
```

`--result-file` writes registry command results as an object containing `status` and `result`; validation and operation commands write their structured result directly. The `--env-file` and `--env-file-if-present` options are mutually exclusive.

`cw clean` removes generated app `dist/`, `.wrangler/` and `.creator-workspace/` directories, plus `.output/` command artifacts in every registered workspace. It preserves source files, package manifests and configuration. It also writes its removed-path summary when `--result-file` is supplied. `npm run clean` is a root convenience alias for this platform command.

## Validation scopes and target resolution

Validation has three scopes:

- **Packages** discovers every npm package in the selected workspace, validates its package manifest, infers a required `unit-tests` check when `scripts.test` exists, and runs declared required checks.
- **Apps** discovers every application in the selected workspace, validates each application contract, runs the build and any inferred `scripts.test` unit-test check, then runs selected app-owned checks.
- **Workspaces** discovers and validates the registered workspace graph, validates each workspace contract, runs each workspace root's inferred `scripts.test` and declared script checks, and composes package and app validation for every selected workspace.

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
cw validate plan --scope apps --tag browser,preview
```

Package-targeted validation selects only the requested package. Dependent-package expansion is not part of the validation CLI. Application and workspace selectors resolve through the same registry used by the operational CLI. A workspace selector matches its root package name, directory name or registered relative path.

The root `npm run validate` script directly invokes `cw validate workspaces`; it has the same environment-file behavior as any direct CLI invocation. Workspace validation includes each registered workspace root's required `scripts.test` during pre-validation, as well as package and application checks. Use `--env-file-if-present` or `--env-file` when validation needs an explicitly selected environment file.

## Declaring checks

Workspaces, packages and applications may declare additional script checks in `creatorWorkspaceValidation.checks`:

```json
{
  "creatorWorkspaceValidation": {
    "checks": [
      { "id": "browser-tests", "script": "test:browser", "required": false, "tags": ["browser"] }
    ]
  }
}
```

Each check points to a script in the same manifest's `scripts` object. A required `unit-tests` check is inferred automatically when `scripts.test` exists; do not declare it again. `required` must be a boolean. Required checks always run. Optional script checks run only when at least one `--tag` is supplied and every requested tag is present in that check's `tags` array. `--all` selects every declared script check, including optional ones. The optional `creatorWorkspaceValidation` object supports only the `checks` property; unknown properties are rejected.

Application contract validation and builds are automatic native pre-validation checks. An application's `scripts.test` is inferred automatically; optional application scripts use the same owner-declared check shape and may be selected with tags, for example:

```sh
cw validate apps --app idea-garden --tag browser,preview
cw validate apps --app idea-garden --tag deployment,preview
cw validate workspaces --tag browser,preview
cw validate workspaces --all
```

Native live validation is not an optional script check and is not selected by `--tag` or `--all`. The application declares its profile-specific live-test entry point through `creatorWorkspaceApp.tests.live`; run it with `cw test:live --profile preview --app idea-garden`, or use the deploy workflow's verify stage. Live validation requires an explicit profile and an HTTPS deployment URL. `--all` applies only to declared script checks.

`cw validate plan` uses the same registry discovery and selection rules but does not execute checks. It reports the selected workspaces, automatic contract/app checks and declared scripts.

Independent checks continue after failures. The result records each check as passed, failed or skipped and provides one aggregate status and report. The terminal summary is concise by default and suppresses check lifecycle chatter and raw stdout/stderr; add `--raw-output` to a validation command when the full live stream is useful. Captured task logs remain available in the run directory and through `npm run inspect`, which starts the local read-only inspector on loopback. Packages without inferred or declared checks do not produce synthetic empty results. A prerequisite failure should be treated as a failure of that check; validation does not silently claim a complete pass.

## Registry discovery and resolution

Each registry domain supports `list` and `resolve` commands. List commands show every matching entity in the registered graph; resolve commands require an explicit selector and return exactly one entity.

```sh
cw apps list
cw apps resolve --app idea-garden
cw apps resolve --app @creator-workspace/app-idea-garden

cw packages list
cw packages resolve --package @creator-workspace/platform-registry
cw packages resolve --package platform-observability

cw workspaces list
cw workspaces resolve --workspace creator-workspace-kit
cw workspaces prepare
```

Application selectors accept the application ID, its npm package name, or a path relative to a registered workspace. Duplicate application IDs across registered workspaces are rejected. Package selectors accept the full npm package name or its unscoped final segment when that short name is unique. Use the full npm name to disambiguate collisions. Workspace selectors accept the workspace package name, directory name or registered relative path.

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

## Environment files

The CLI loads the default `.env` file for operations and validation commands that may consume environment configuration (build, test, live test, deploy, migrate, workflow and validation execution). The read-only `cw validate plan` command does not load the default file. Registry-only commands (`apps`, `packages`, `workspaces` and `diagnostics`) do not load the default file. Supplying `--env-file`, `--env-file-if-present` or `CW_ENV_FILE` explicitly opts any command into environment loading, including registry-only commands. Use the global `--env-file <path>` when the selected file is required; a missing file is an error. Use `--env-file-if-present <path>` when a local file should be loaded if available but may be absent in CI. Both modes reject symlinks, non-regular files and malformed content, and shell environment variables take precedence over file values. The two CLI options are mutually exclusive. `CW_ENV_FILE` is used only when neither CLI option is supplied and remains a required selection when set.

## Command adapter subprocess environment

The GitHub command adapter uses an explicit environment allowlist for preparation and diagnostics subprocesses: `PATH`/`Path`, home and Windows system variables, temporary-directory variables, `PATHEXT`, `ComSpec`, `CI`, `GITHUB_ACTIONS`, `GITHUB_WORKSPACE`, `RUNNER_TEMP` and `RUNNER_TOOL_CACHE`. Arbitrary values loaded from `.env` or `.env.preview`, including credentials with names the CLI does not know about, are excluded. The operational execution subprocess retains the loaded environment because deployment and validation commands may require those values. This allowlist limits inherited variables; it is not a sandbox. Subprocess code still runs with the runner's operating-system permissions and can access files and network resources available to that process.

## Optional run output

CLI commands persist a complete run under `.output/runs/` by default. Pass the global `--output-dir <path>` or set `CW_OUTPUT_DIR` to select another location. The `diagnostics verify` command reads an existing capture directory and is not captured into that directory. The command lifecycle uses `--allow-active-run` to verify its own run before the owning manager performs finalization; all other runs must already have valid terminal manifests and events. When enabled, storage failures are command failures. Captured events, results and stdout/stderr are redacted; treat them as operational data and review before sharing.

## Project commands

```sh
npm test
npm run validate
npm run cw -- apps list
npm run cw -- apps resolve --app idea-garden
npm run cw -- packages list
npm run cw -- packages resolve --package @creator-workspace/platform-registry
npm run cw -- workspaces list
npm run cw -- workspaces resolve --workspace creator-workspace-kit
npm run cw -- validate packages
npm run cw -- validate apps
npm run cw -- validate workspaces
npm run cw -- validate plan
npm run cw -- validate workspaces --workspace creator-workspace-kit
npm run cw -- workspaces prepare
npm run cw -- workflow deploy --app idea-garden --profile preview
npm run deploy:idea-garden
npm run deploy:idea-garden:dry-run
```

The root `npm run validate` is a direct alias for `cw validate workspaces`. Workspace validation automatically runs the workspace root's required `scripts.test` when present, alongside package and application checks. The platform CLI owns discovery, execution and reporting; no root validation wrapper is required.


Validation output is grouped into a concise summary, inventory/check counts, and a task-results list (including passed, failed, blocked and skipped checks). Captured stdout/stderr is not printed by default. Use `--raw-output` to stream it; raw output wraps each task with explicit `TASK START` and `TASK END` markers. The local inspector refreshes only when requested, so expanded task details remain open while browsing.
