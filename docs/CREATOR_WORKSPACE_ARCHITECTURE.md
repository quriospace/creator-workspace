# Creator Workspace package architecture

## Goal

The platform is package-based. Every reusable package has a deliberate public API, declared dependencies, package-owned tests and enough metadata/documentation to be packed and extracted without relying on its physical location in this workspace.

The primary workspace remains the development and integration environment. Package extraction is a first-class design constraint, not a requirement to split workspaces or publish packages now.

## Responsibility boundaries

- **Applications** own product behavior, Worker/browser entry points, application dependencies, build scripts, tests, deployment configuration and migrations.
- **Capabilities** expose provider-neutral application services and declare the services they require/provide.
- **Integrations** package cross-application SDK/client behavior that does not fit the request-time runtime capability model.
- **Providers** implement concrete infrastructure or host-service interfaces.
- **Runtime** composes declared capabilities and request-time providers for Worker requests only.
- **Platform contracts** define small, stable application/provider declarations and operation request/context/result shapes.
- **Registry** discovers and indexes the workspace graph, applications and packages; validates workspace/application/package declarations; and resolves selectors and package dependencies. It does not own validation policy, check selection or dependent-package expansion.
- **Platform validation** owns validation policy, target coordination, check selection, script and native live-test execution, and aggregate results. Build, deployment and migration retain dedicated operation packages.
- **Orchestration** sequences named workflows and forwards execution context; validation coordination and results belong to platform-validation.
- **CLI** parses commands, loads environment files, resolves applications and delegates to registry, platform-validation, orchestration and operation packages.
- **GitHub Actions** selects the exact caller source revision and GitHub Environment, performs the unavoidable initial platform bootstrap and invokes the CLI. The registry owns workspace graph interpretation and declaration discovery; platform-validation owns validation policy and execution. The workspaces capability materializes registered workspace sources through Git and installs dependencies independently.

Runtime does not depend on platform operation executors. Platform operations do not import runtime. GitHub authorization and workflow orchestration remain in `.github`; ordinary Git operations for registered workspaces belong to the platform workspaces package.

## Where a change belongs

Use this decision guide before creating a package or moving code. The owning layer is determined by the responsibility being implemented, not by which application currently calls it.

| If the change is about... | Put it in... | It must not become... |
| --- | --- | --- |
| Product routes, UI, business rules, Worker entry points, app-specific validation, live-test assertions, migrations or deployment declarations | `packages/apps/<app>` | A generic platform feature or provider implementation |
| A reusable application service with provider-neutral behavior and domain semantics | `packages/capabilities/<name>` | An infrastructure SDK wrapper or workflow executor |
| A cross-application SDK/client or adapter that composes external services but is not a provider-neutral domain capability | `packages/integrations/<name>` | A catch-all home for business logic or infrastructure provider implementations |
| A concrete implementation of an infrastructure or host-service contract (Cloudflare, Supabase, etc.) | `packages/providers/<name>` | Application policy, product behavior or workflow sequencing |
| Request-time assembly of an app's declared capabilities and host-service providers for Worker requests | `packages/runtime` | Build/deploy/migration orchestration or a general CLI |
| Stable manifest, provider, operation, result or artifact shapes shared across packages | `packages/platform/contracts` | Discovery, persistence, provider loading or workflow execution |
| Discovering workspaces, applications and packages; validating structural declarations; resolving selectors and package dependencies | `packages/platform/registry` | Validation policy, check selection, dependent-package expansion, Git checkout or dependency installation |
| Validation policy, validation target coordination, tag selection, script checks, native profile-specific live-test execution and aggregate results | `packages/platform/validation` | Registry-owned validation selection, workflow sequencing or app-specific assertions in platform code |
| Generic build, deploy or migration execution | The matching `packages/platform/<operation>` package | App-specific business rules or provider-specific SDK mechanics |
| Sequencing operations into named workflows and forwarding shared execution context/events | `packages/platform/orchestration` | Validation policy/selection/results, installing dependencies, choosing GitHub permissions or owning provider implementations |
| Public command parsing, environment-file loading and delegation to platform services | `packages/platform/cli` | Reimplementing operation logic in root scripts |
| Run event/output capture, manifests, artifacts and diagnostics integrity | `packages/platform/observability` | GitHub Actions job sequencing, artifact transport or UI presentation |
| Registered workspace Git checkout, safe materialization and independent dependency preparation | `packages/platform/workspaces` | Workspace graph interpretation or GitHub authorization policy |
| Checkout revision for caller source, GitHub Environment selection, permissions, secrets exposure, Actions outputs and artifact transfer | `.github/workflows` and `.github/scripts` | A generic platform package |

### Boundary rules

1. **Applications declare; platform executes.** An application owns its product and app-specific lifecycle inputs. Generic platform operations interpret those declarations and perform the requested operation.
2. **Capabilities define behavior; providers implement infrastructure.** Keep domain semantics and provider-neutral contracts out of Cloudflare/Supabase-specific packages. Keep vendor SDK details behind provider APIs.
3. **Runtime is request-time only.** It composes capabilities and request-time providers for Worker execution. It must not import platform operation executors. Platform operations must not import runtime.
4. **Orchestration sequences; it does not implement operations.** It calls operation packages and passes context through. It must not install packages or contain GitHub-specific behavior.
5. **Contracts stay small and stable.** Contracts define validated shapes and public interfaces. Registry discovery, event persistence, operation journaling and command parsing belong to their owning packages.
6. **GitHub is an adapter boundary.** GitHub-specific checkout, permissions, environment selection, job outputs and artifact transfer stay under `.github`. Workflows invoke `cw`; generic packages must not depend on GitHub Actions.
7. **Root scripts are entry points, not a second platform.** Keep root scripts thin: delegate to the installed `cw` CLI or provide narrowly scoped workspace integration conveniences. Do not duplicate CLI parsing or operation execution there.
8. **Dependencies point through public APIs.** Import package roots or explicitly documented subpaths. Never reach into another package's `src/` tree, use workspace-relative `file:` dependencies, or install providers during an operation.
9. **Do not create a package for file organization alone.** Create or split a package only when it establishes a real ownership, dependency, public API or independent validation boundary.

### Agent change-placement checklist

Before editing, answer these questions in the task plan:

- Which responsibility in the table owns the behavior?
- Is the behavior application-specific, provider-neutral, infrastructure-specific, request-time, or an operational concern?
- Which package's public API and manifest should change?
- Which layer must remain independent (especially runtime vs platform operations and generic platform vs GitHub)?
- Which package README, architecture section and validation checks are authoritative for the change?

If a change appears to cross boundaries, keep each responsibility in its owning layer and connect them through the existing public contract. Do not move code across layers merely to reduce file size or avoid a small adapter.

## Multi-workspace model

The CLI working directory is the primary workspace. Its root `package.json` may declare additional workspace paths under `creatorWorkspace` (`contractVersion: 1`). The platform registry owns manifest interpretation, graph traversal, source/path validation and emits a workspace materialization plan; the platform workspaces capability materializes the plan through Git and safely prepares dependencies. Workspace discovery inspects every path component with `lstat()` before canonicalization and rejects symlink components. Application packages declare their own contract under `creatorWorkspaceApp` (`contractVersion: 2`). Each workspace contributes applications from its own configured `applications.roots` (default: `packages/apps` and `apps`). Workspace references are relative to the declaring workspace, are traversed transitively, and are deduplicated by canonical path; cycles do not cause repeated discovery. Application IDs must be unique across the resulting workspace graph.

A registered workspace is a discovery boundary, not an npm installation boundary. The registry does not merge `node_modules`, package locks, package-validation graphs or dependency installation. Applications own their dependency declarations. Providers and capabilities contributed by any workspace are consumed as normal packages when they are declared by an application and installed in that application's dependency graph. Provider loading remains relative to the application manifest; runtime capability imports remain application/package-manager concerns.

See [Workspace model](WORKSPACES.md) for the current configuration, CLI behavior, source materialization and dependency-ownership rules.

## Dependency direction

```text
Applications
  ├── Capabilities
  ├── Runtime
  ├── Providers (declared dependencies)
  └── Application-owned Worker/browser/build/test/migration files

Runtime
  ├── Capability public APIs
  └── Request-time provider public APIs

CLI
  ├── Registry
  ├── Orchestration
  └── Operation packages
        ├── Platform contracts
        └── Declared providers

GitHub Actions
  └── CLI
```

Package dependencies are declared by package name and semantic version. Consumers import from package roots or deliberate public subpaths, never from another package's `src/` implementation files.

## Reusable library structure

Reusable libraries use this structure:

```text
packages/
  <category>/
    <package-name>/
      package.json
      README.md
      CHANGELOG.md             # only when independently versioned
      src/
        index.mjs
        <implementation>.mjs
      tests/
        <feature>.test.mjs
```

Applications are intentionally different: they own Worker, browser, migration, build and deployment entry points. Do not force application packages into the library template.

Library conventions:

1. Every reusable library has `src/index.mjs`. The `@creator-workspace/platform-cli` package is an executable-only exception: it exposes the `cw` binary and no supported package-root API.
2. The package root is the default consumer import.
3. The root barrel exports only the deliberate public API.
4. Implementation helpers remain private unless a real consumer needs a documented subpath.
5. Every public root/subpath has an export target and package-root import coverage.
6. `./package.json` is exposed where consumers need package metadata.
7. Package-owned tests live under `tests/`; READMEs explain ownership and public entry points.
8. Do not add TypeScript declarations or a `types` field to this JavaScript-only workspace.
9. Do not add a changelog until a package is independently versioned/released.

See [package distribution](PACKAGE_DISTRIBUTION.md) for automated checks.

## Package manager and extraction

The workspace uses npm workspaces. Internal dependencies use normal package-name semver ranges; workspace packages with compatible versions are linked by npm during root installation. Do not use workspace-relative `file:` dependencies.

Install the workspace dependency graph once from the workspace root:

```sh
npm ci --ignore-scripts --no-audit --no-fund
```

Application `postinstall` scripts must not traverse the workspace to bootstrap sibling packages. Deployment, migrations and package validation must not install provider/package dependencies while an operation is running. Providers are loaded from the dependency graph installed before the operation.

A package with no internal dependencies can be extracted on its own. A package with internal dependencies is extracted with its compatible dependency group or after its dependencies are published and available from a registry. Package distribution tests verify root imports, export targets and packability. Actual publication and workspace splitting are deferred.

The committed root `package-lock.json` is the source of exact workspace dependency resolution. CI uses `npm ci` so an out-of-sync manifest/lockfile fails rather than silently rewriting the lockfile; see [package distribution](PACKAGE_DISTRIBUTION.md).

## Package metadata and compatibility

- npm package versions follow semantic versioning.
- Capability `creatorWorkspaceCapability.contractVersion`, provider `creatorWorkspaceProvider.contractVersion` and runtime provider `runtime.contractVersion` identify interface generations, not npm package versions.
- Breaking public API or interface changes require an appropriate major version/contract generation change.
- Additive, backward-compatible API/contract changes are minor; compatible fixes are patch.
- Providers must implement the contract generation and exact methods required by their consumer.
- Keep compatibility rules close to the owning package README and this versioning policy.

## Identity capability

Identity is a provider-neutral application capability. The Identity Hub composes it directly; it is not part of the generic request-time runtime manifest.

- `@creator-workspace/capability-identity` owns provider-neutral authentication operations, input/CAPTCHA validation, guest-account invariants, the browser-facing client and consumer Worker adapter.
- `@creator-workspace/provider-supabase-identity` implements the provider contract. Its `/worker` entry point keeps the browser Supabase SDK out of Worker bundles.
- Identity Hub composes the capability with the provider. Consumer apps use the capability API and communicate with the Hub through the shared-session cookie.

See [Identity lifecycle and security](IDENTITY.md) for the authoritative description of authentication, session ownership, cookie handling, redirects and provider boundaries.

The identity capability uses the ordinary `creatorWorkspaceCapability` metadata contract; no identity-specific registry or metadata contract is required.

## Small platform contracts

Platform contracts own stable shapes and validation for application/provider manifests, operation requests/contexts/results and artifact descriptors. They are not a general-purpose utility library.

Operation journaling, workspace/application discovery, provider loading and dependency installation belong to their owning platform/CLI layers. Keep contracts small and versioned. A workspace contributes application directories; providers and capabilities remain ordinary packages resolved through each application's declared dependency graph.

## Application ownership

Application-specific routing, business rules, UI, browser code, Worker bindings, build output and migrations remain in the application. A large Worker entry point can be split into application-owned modules as the application grows; do not move product logic into platform packages to make files smaller.

## GitHub command workflow

The `.github/workflows/run-command.yml` entry point handles PR comments and manual dispatch, routing `cw ...` and declared `npm run ...` commands to separate reusable workflows. Reusable workflow and composite-action definitions load from trusted `main`; the caller's exact source revision is checked out separately for execution. The CW workflow prepares the selected workspace graph before invoking the CLI. The npm workflow uses the same trusted workspace preparation before running a declared root script, without deployment credentials or a GitHub Environment.

PR-comment resolution validates the commenter and rejects fork PRs before checkout. CW execution uses the Development Environment for PR comments and the protected Production Environment only for manual dispatch from `main`. Deployment credentials are mapped only to the CLI execution step after Environment approval; PR-controlled code can access those credentials, so Environment approval is a credential-release boundary, not a sandbox. The CLI remains authoritative for command parsing, application resolution, validation and operation execution. See [GitHub workflow operations](GITHUB_WORKFLOWS.md) for the complete trigger, permissions, artifact and credential contract.

Validation is author-invoked; there are no automatic validation runs on PR pushes or pushes to `main`.

## Validation

Use the public CLI:

```sh
cw validate packages
cw validate apps --app idea-garden
cw validate workspaces
cw validate workspaces --workspace creator-workspace-kit
cw validate plan --scope apps --tag browser,preview
```

Package validation is opt-in through an object-valued `creatorWorkspaceValidation` in a package's `package.json`. Packages without the declaration remain discoverable as ordinary npm packages but are excluded from package validation planning and execution; the concise empty object `{}` is sufficient to opt in, and `checks` is optional. For opted-in packages and applications, `scripts.test` is inferred as the required `unit-tests` check, and additional `creatorWorkspaceValidation.checks` entries reference same-manifest scripts with a boolean `required` flag and optional tags. Required checks run by default. Optional checks run when every tag requested with `--tag` is present on the declaration, or when `--all` is used. Tags are conjunctive, not alternatives. Tag selection and validation target coordination belong to platform-validation; registry continues to discover and resolve all ordinary packages. Workspace and application contracts, plus native application build checks, remain automatic and independent of package opt-in. Native live validation is separate from tagged script checks and runs through `cw test:live --profile preview --app idea-garden` or the deploy workflow's verify stage. No validation runs automatically on every commit; see [testing governance](../governance/TESTING.md).


## Platform observability

The platform observability package owns run lifecycle capture, persisted event/output artifacts and provider-neutral diagnostics integrity verification. Its public API validates run manifests, required command logs, storage-error inventories, event JSONL completeness and deterministic file digests. CI-specific adapters remain outside the package: root scripts translate command-line arguments and publish GitHub Actions outputs, while workflow YAML owns artifact transfer and job sequencing. Presentation and local browsing are separate concerns and must not be added to the observability data/storage core.
