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

Because builds for the same application share the same artifact directory and integrity metadata, operations that can mutate or consume those files must not overlap for that application.

The required serialization boundary is the application, not the invoking workspace. It must coordinate invocations from different workspaces and different machines (including separate CI runners). A process-local mutex is insufficient.

The lock must protect the complete critical section that can affect artifact correctness—at minimum build and the corresponding deployment consumption—not just the final provider deployment call. Lock acquisition, timeout/failure behavior, release on success/failure, and stale-lock recovery must be defined by the implementation.

This is a concurrency safeguard; it is not a reason to create per-invocation artifact directories or change artifact ownership.

## Scope of discovery versus execution

The registry may discover applications across the transitive registered-workspace graph so that explicit selectors, application listing and cross-workspace references work.

Discovery scope does not automatically define bulk-operation scope:

- `cw apps list` and explicit `--app <id-or-path>` can resolve applications in registered workspaces.
- `cw test --all` means all applications belonging to the current workspace, not all applications in every registered workspace.
- `cw build --all` should follow the same explicit current-workspace scope unless a separate cross-workspace bulk option is introduced.
- Package validation remains scoped to the current workspace.

Do not silently broaden execution scope merely because the registry can see more applications.

## Non-goals

This model does not introduce:

- separate invocation, deployment or environment contexts as configurable abstractions;
- environment inheritance between workspaces or a platform credential vault;
- per-caller build output directories or relocated application artifacts;
- merged lockfiles, merged `node_modules`, or automatic dependency installation across workspaces;
- implicit source copying, vendoring or forking;
- implicit cross-workspace bulk execution.

## Implementation invariants

Changes to the CLI and operation packages must preserve these invariants:

1. Resolve the selected app before choosing its application working directory.
2. Use the selected app's root consistently for application-relative commands, artifacts, metadata, migrations and provider resolution.
3. Load the environment once from the CLI invocation and pass it through; never reload an app-workspace `.env` implicitly.
4. Keep explicit env-file selection authoritative.
5. Keep artifact output and integrity metadata at the application's existing configured locations.
6. Serialize conflicting build/deploy operations by application across callers and machines.
7. Keep registry discovery separate from bulk-operation scope.
8. Preserve each workspace's independent dependency installation and package-validation boundary.
