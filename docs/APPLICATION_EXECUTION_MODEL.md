# Application execution model

## Purpose

Registered workspaces make applications discoverable across workspace boundaries. They do not change which workspace owns an application or how that application is built.

The selected application's owning workspace is the single application execution context. The CLI may be launched from another registered workspace, but after resolving the application, application operations use the selected application's own files, dependencies, scripts and configured paths.

The environment is supplied by the CLI invocation. It is not inferred from, switched to, or loaded from the selected application's workspace.

## Core model

There are two independent inputs to one application execution:

1. **Application context** — established by resolving the selected application. It is the workspace and application directory where that application belongs.
2. **Invocation environment** — the environment variables already present in the CLI process, supplemented by the explicitly selected environment file according to the existing CLI rules.

These are not multiple workspace execution contexts. There is one application context and one supplied environment.

### Ownership

| Concern | Authority |
| --- | --- |
| Application identity and manifest | Selected application |
| Application workspace and working directory | Selected application's owning workspace |
| Build command and build dependencies | Selected application |
| Build output and artifact location | Selected application's existing application contract |
| Application metadata and artifact integrity manifest | Selected application |
| Tests, migrations and application-relative files | Selected application |
| Environment variables | CLI invocation |
| Explicit `--env-file` selection | CLI invocation |
| Deployment profile, credentials and target values | Supplied environment and explicit CLI options |
| Deployment implementation | Selected application's declared provider/contract, executed with supplied environment |

Workspace registration is discovery and resolution. It does not transfer application ownership, copy source, relocate artifacts, merge dependency installations or create an environment inheritance system.

## Command lifecycle

For an application command such as `cw build --app identity-hub` or `cw deploy --app identity-hub`:

1. Parse the CLI command and options.
2. Load the invocation environment using the existing CLI environment-loading rules. Process environment variables take precedence over values read from the selected env file.
3. Resolve the application ID/path through the registered workspace graph.
4. Use the resolved application's owning workspace and application root as the application execution context.
5. Execute the operation using the selected application's manifest, declared command, dependencies, provider and application-relative paths.
6. Pass the invocation environment through the existing operation/provider contracts. Do not load another `.env` merely because the selected application belongs to another workspace.

The CLI executable can physically reside in a different checkout. Its location does not change the selected application's execution context.

## Environment-file semantics

The CLI invocation supplies the environment:

- In GitHub Actions, the workflow/repository supplies environment variables and secrets. The CLI uses those process environment values.
- Locally, `--env-file` explicitly selects the file to load. `CW_ENV_FILE` and the existing default `.env` behavior remain supported as currently implemented.
- Values from the process environment override values loaded from the file.
- An explicit env-file path must remain the path selected by the caller. Resolving an application in another workspace must never cause the CLI to substitute that application's `.env`.

A relative env-file path follows the CLI's documented path-resolution rule; an absolute path is independent of the caller's working directory. This document does not introduce a new env-file convention or credential store.

## Build and artifact contract

An application must be independently buildable and must produce its output at the same configured location regardless of which registered workspace initiated the command.

For example, if an application's contract declares `dist` as its artifact directory, the build continues to produce `<application-root>/dist`. Its artifact integrity metadata remains at the existing application-owned location, `<application-root>/.creator-workspace/artifact.json`.

Do not redirect build output or move artifact metadata to the CLI caller's workspace. A deployment from another workspace consumes the selected application's normal build output and contract.

This preserves predictable build behavior and avoids making an application behave differently based on its caller.

## Deployment concurrency

Cross-invocation deployment serialization is deliberately out of scope for this implementation. Build artifacts remain application-owned and concurrent operations could contend for them; coordination will be addressed if and when real usage demonstrates the need. No lock, queue or per-invocation artifact isolation is introduced by this change.

## Scope of discovery versus execution

The registry discovers applications across the transitive registered-workspace graph. Explicit selectors and bulk operations can therefore target applications in any registered workspace. For example, a standalone workspace can run `cw deploy --app identity-hub --profile preview` when `identity-hub` belongs to a registered upstream workspace.

`--all` remains supported only by `build` and `test`, and means every application discovered across all registered workspaces. This is intentional: discovery and bulk-operation scope use the same registered-workspace graph. Package validation remains scoped to the current workspace because it validates that workspace's platform packages, not its registered applications.

## Non-goals

This model does not introduce:

- separate invocation, deployment or environment contexts as configurable abstractions;
- environment inheritance between workspaces or a platform credential vault;
- per-caller build output directories or relocated application artifacts;
- merged lockfiles, merged `node_modules`, or automatic dependency installation across workspaces;
- implicit source copying, vendoring or forking;
- cross-invocation deployment locks or queues (deferred until needed).

## Implementation invariants

Changes to the CLI and operation packages must preserve these invariants:

1. Resolve the selected app before choosing its application working directory.
2. Use the selected app's root consistently for application-relative commands, artifacts, metadata, migrations and provider resolution.
3. Load the environment once from the CLI invocation and pass it through; never reload an app-workspace `.env` implicitly.
4. Keep explicit env-file selection authoritative.
5. Keep artifact output and integrity metadata at the application's existing configured locations.
6. Keep `--all` scoped to all applications discovered across the registered-workspace graph.
7. Preserve each workspace's independent dependency installation and package-validation boundary.


## Platform command lifecycle entry point

Automation invokes one platform-owned command lifecycle entry point:

`cw command run --text "cw ..."`

The platform CLI performs command preflight, executes the requested operation, finalizes captured observability output and verifies diagnostics. It reports preparation, execution and diagnostics outcomes through the caller-provided GitHub step output file when present. GitHub remains responsible for provisioning the runner, selecting the protected Environment, supplying credentials, transferring source/output artifacts and publishing the command report. These are GitHub integration concerns, not application lifecycle policy.

The GitHub preparation action performs only the unavoidable bootstrap of the Creator Workspace checkout so the CLI can start. After bootstrap, `@creator-workspace/platform-registry` interprets and validates the registered workspace graph and produces the materialization plan; `@creator-workspace/platform-workspaces` owns registered-repository Git operations, safe source materialization, final graph verification and independent dependency installation. GitHub supplies the runner boundary and initial bootstrap, not the registered-workspace lifecycle.
