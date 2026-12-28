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
- **Platform contracts** define small, stable application/provider declarations, operation request/context/result shapes and the immutable event envelope.
- **Platform foundation** provides shared process execution and event-delivery primitives used across platform capabilities.
- **Registry** discovers and indexes the workspace graph, applications and packages; validates declarations; resolves selectors and package dependencies; and selects affected validation packages.
- **Operation packages** implement build, testing, deployment and migration behavior.
- **Orchestration** coordinates named workflows and package validation; it owns sequencing, not provider installation.
- **CLI** parses commands, loads environment files, resolves applications and delegates to registry/orchestration/operation packages.
- **GitHub Actions** selects the exact caller source revision and GitHub Environment, performs the unavoidable initial platform bootstrap and invokes the CLI. The registry owns workspace graph interpretation and validation; the workspaces capability materializes registered workspace sources through Git and installs dependencies independently.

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
| Stable manifest, provider, operation, result, artifact and event-envelope shapes shared across packages | `packages/platform/contracts` | Discovery, persistence, process execution or event delivery |
| Discovering workspaces, applications and packages; resolving declarations/dependencies; selecting validation targets | `packages/platform/registry` | Git checkout, dependency installation or running GitHub-specific policy |
| Cross-cutting process execution and event delivery primitives | `packages/platform/foundation` | Capability-specific execution or event persistence |
| Generic build, test, deploy or migration execution | The matching `packages/platform/<operation>` package | App-specific business rules or provider-specific SDK mechanics |
| Sequencing operations into named workflows and forwarding shared execution context/events | `packages/platform/orchestration` | Installing dependencies, choosing GitHub permissions or owning provider implementations |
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
- Which package README, architecture section and validation group are authoritative for the change?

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
  ├── Foundation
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

Identity is a provider-neutral application capability, even though the current Identity Hub instantiates it directly rather than declaring it in the generic request-time runtime manifest. Runtime composition is an implementation mechanism; it does not define whether a service is a capability.

- `@creator-workspace/capability-identity` owns generic authentication operations, input/CAPTCHA validation, guest-account invariants, the browser-facing identity client and the consumer Worker session adapter.
- All three public methods are exported from the package root. Browser and Worker applications import the same package API without a special identity subpath.
- `@creator-workspace/provider-supabase-identity` implements the provider-neutral auth contract. Its separate `/worker` subpath is retained because its Worker verifier must not pull the browser Supabase SDK into the Worker bundle.
- Identity Hub owns authentication UI, shared-cookie issuance, redirect policy and the Hub session endpoint. The Supabase browser SDK running on the Hub origin exclusively owns provider session persistence and refresh-token rotation.
- The shared cookie contains only an encrypted access token. Consumer applications forward the opaque cookie through the Service Binding and never receive provider refresh tokens.

The identity capability uses the ordinary `creatorWorkspaceCapability` metadata contract. There is no identity-specific metadata contract or registry because no separate identity metadata consumer requires one.

## Small platform contracts

Platform contracts own stable shapes and validation for application/provider manifests, operation requests/contexts/results and artifact descriptors. They are not a general-purpose utility library.

Operation journaling, workspace/application discovery, provider loading and dependency installation belong to their owning platform/CLI layers. Keep contracts small and versioned. A workspace contributes application directories; providers and capabilities remain ordinary packages resolved through each application's declared dependency graph.

## Application ownership

Application-specific routing, business rules, UI, browser code, Worker bindings, build output and migrations remain in the application. A large Worker entry point can be split into application-owned modules as the application grows; do not move product logic into platform packages to make files smaller.

## GitHub command workflow

The single `.github/workflows/cw-command.yml` entry point supports PR comments and manual dispatch. There are no automatic package-validation triggers on PR pushes or pushes to `main`.

- PR comments check out the exact PR head workspace/SHA and use Development.
- Manual dispatch from `main` checks out the exact dispatched main SHA and uses Production.
- Manual dispatch from any other branch checks out that exact branch SHA and uses Development.
- The workflow installs workspace dependencies once before the command and exposes only command-required secrets to the CLI execution step. Validation and live tests receive no deployment/database secrets; live-test modules run with a sanitized process environment.
- The CLI is authoritative for command parsing, profile selection, application resolution and operation execution.
- A PR head change during execution is reported but does not independently fail, cancel or retry the operation.

The Development and Production GitHub Environments are the security boundary. Production can only be selected from `main`. The author chooses which CLI command and validation group to run.

## Validation

Use the public CLI:

```sh
cw validate packages --contracts-only
cw validate packages --group must
cw validate packages --group browser
cw validate packages --group all
cw validate packages --package @creator-workspace/platform-registry
```

Every package explicitly declares `creatorWorkspaceValidation` with a non-empty `must` group; the registry does not infer checks from npm scripts. Every package's `must` group is selected by default; `--package` narrows the selection to that package and its transitive dependents unless `--skip-dependents` is supplied. Additional named groups are package-owned and `all` is derived as the deduplicated union of their declared groups. No package validation runs automatically on every commit; see [testing governance](../governance/TESTING.md).


## Platform observability

The platform observability package owns run lifecycle capture, persisted event/output artifacts and provider-neutral diagnostics integrity verification. Its public API validates run manifests, required command logs, storage-error inventories, event JSONL completeness and deterministic file digests. CI-specific adapters remain outside the package: root scripts translate command-line arguments and publish GitHub Actions outputs, while workflow YAML owns artifact transfer and job sequencing. Presentation and local browsing are separate concerns and must not be added to the observability data/storage core.
