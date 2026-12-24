# Creator Workspace package architecture

## Goal

The platform is package-based. Every reusable package has a deliberate public API, declared dependencies, package-owned tests and enough metadata/documentation to be packed and extracted without relying on its physical location in this repository.

The monorepo remains the development and integration environment. Package extraction is a first-class design constraint, not a requirement to split repositories or publish packages now.

## Responsibility boundaries

- **Applications** own product behavior, Worker/browser entry points, application dependencies, build scripts, tests, deployment configuration and migrations.
- **Capabilities** expose provider-neutral application services and declare the services they require/provide.
- **Integrations** package cross-application SDK/client behavior that does not fit the request-time runtime capability model.
- **Providers** implement concrete infrastructure or host-service interfaces.
- **Runtime** composes declared capabilities and request-time providers for Worker requests only.
- **Platform contracts** define small, stable application/provider declarations and operation request/context/result shapes.
- **Registry** discovers and validates applications and packages, resolves selectors and package dependencies, and selects affected validation packages.
- **Operation packages** implement build, testing, deployment and migration behavior.
- **Orchestration** coordinates named workflows and package validation; it owns sequencing, not provider installation.
- **CLI** parses commands, loads environment files, resolves applications and delegates to registry/orchestration/operation packages.
- **GitHub Actions** selects the exact source revision and GitHub Environment, installs workspace dependencies and invokes the CLI.

Runtime does not depend on platform operation executors. Platform operations do not import runtime. Git/GitHub behavior remains in `.github`, not in generic platform packages.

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
8. Do not add TypeScript declarations or a `types` field to this JavaScript-only repository.
9. Do not add a changelog until a package is independently versioned/released.

See [package distribution](PACKAGE_DISTRIBUTION.md) for automated checks.

## Package manager and extraction

The repository uses npm workspaces. Internal dependencies use normal package-name semver ranges; workspace packages with compatible versions are linked by npm during root installation. Do not use repository-relative `file:` dependencies.

Install the workspace dependency graph once from the repository root:

```sh
npm ci --ignore-scripts --no-audit --no-fund
```

Application `postinstall` scripts must not traverse the repository to bootstrap sibling packages. Deployment, migrations and package validation must not install provider/package dependencies while an operation is running. Providers are loaded from the dependency graph installed before the operation.

A package with no internal dependencies can be extracted on its own. A package with internal dependencies is extracted with its compatible dependency group or after its dependencies are published and available from a registry. Package distribution tests verify root imports, export targets and packability. Actual publication and repository splitting are deferred.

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
- Identity Hub owns authentication UI, provider session persistence, cookie issuance, redirect policy and the Hub session endpoint.
- Consumer applications forward the opaque shared cookie through the Service Binding and do not receive provider refresh tokens.

The identity capability uses the ordinary `creatorWorkspaceCapability` metadata contract. There is no identity-specific metadata contract or registry because no separate identity metadata consumer requires one.

## Small platform contracts

Platform contracts own stable shapes and validation for application/provider manifests, operation requests/contexts/results and artifact descriptors. They are not a general-purpose utility library.

Operation journaling, workflow sequencing, package discovery, provider loading and dependency installation belong to their owning platform/CLI layers. Keep contracts small and versioned.

## Application ownership

Application-specific routing, business rules, UI, browser code, Worker bindings, build output and migrations remain in the application. A large Worker entry point can be split into application-owned modules as the application grows; do not move product logic into platform packages to make files smaller.

## GitHub command workflow

The single `.github/workflows/cw-command.yml` entry point supports PR comments and manual dispatch. There are no automatic package-validation triggers on PR pushes or pushes to `main`.

- PR comments check out the exact PR head repository/SHA and use Development.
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
