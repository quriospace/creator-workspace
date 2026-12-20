# Creator Workspace package architecture

## Goal

The package-based application system is the target application model. Each application is independently buildable and declares the operations it supports. Reusable platform packages execute those operations; GitHub automation supplies trusted revision, authorization and environment policy. The legacy project pipeline remains a separate system and is not part of package operation execution.

## Responsibility boundaries

- **Applications** own product code, dependencies, build scripts, local tests, live-test assertions, migrations and declarative operation metadata.
- **Platform contracts** define versioned application/provider declarations, profiles, artifacts, operation contexts/results and errors.
- **Platform build** invokes the declared application build and validates portable artifacts.
- **Platform deployment** resolves trusted profiles and provider implementations, then deploys an already-built artifact.
- **Platform testing** runs declared local test groups and app-owned live tests.
- **Platform migrations** plans and applies explicit schema migrations through a provider contract.
- **Application registry** discovers contract-v2 applications from repository-local roots, validates manifests and resolves application selectors. It performs no operations.
- **Platform orchestration** coordinates named end-to-end workflows, their operation order, stage contracts, lifecycle events and aggregate results. It does not provide generic utilities or own single-operation dispatch.
- **Platform CLI** is a thin adapter: standalone commands resolve through the registry and call operation packages directly; named workflow commands call orchestration. It also loads local environment files.
- **Runtime** composes application capabilities and shared request-time services. It does not build, deploy, test or migrate.
- **Providers** implement concrete infrastructure and host-service adapters.
- **GitHub automation** owns Git/PR checks, exact source revisions, authorization, protected environments, concurrency, credentials and cross-job artifact transfer. It invokes shared workflow stages without reimplementing application operation order.

Git/GitHub operations are not part of the registry or orchestration packages. Do not add Git-related context or operations to either layer. GitHub workflows and trusted repository automation own PR/revision authorization, source comparison, protected environments, concurrency and credentials. Local platform commands must remain usable without GitHub credentials or a GitHub API connection.

## Package layout

```text
packages/
  platform/
    contracts/   # @creator-workspace/platform-contracts
    registry/       # repository-local application discovery and selector resolution
    orchestration/  # named end-to-end workflow coordination
    build/       # @creator-workspace/platform-build
    deployment/  # @creator-workspace/platform-deployment
    testing/     # @creator-workspace/platform-testing
    migrations/  # @creator-workspace/platform-migrations
    cli/         # @creator-workspace/platform-cli, executable: cw
  runtime/       # request-time composition
  apps/          # independent application packages
  capabilities/  # composable application features
  providers/     # infrastructure and host-service adapters
```

Each leaf is a package with a root export, package metadata and focused tests. Every library package exposes its public API through `src/index.mjs`; that file is a small export barrel, while implementation lives in named modules. Internal implementation modules are not public imports. Shared helpers belong to the package that owns the invariant; avoid a generic utilities dumping ground.

The runtime remains cohesive. Its manifest-driven capability composition, host-service injection and request-time security mechanics form one responsibility. Runtime must not depend on platform operation executors.

## Application contract v2

An application declares `creatorWorkspace.contractVersion: 2` in `package.json`. The contract includes:

- application ID and artifact directory/entry;
- build command, arguments and explicit build-environment allowlist;
- named local test command groups;
- Preview and Production live-test entry points;
- deployment provider and separate Preview/Production provider configurations;
- optional migration provider, schema and migration directory;
- runtime capability declarations.

Application build and test commands remain app-owned. The platform invokes them and validates outcomes. The app declaration contains no credentials and cannot select a GitHub Environment or redirect Preview to Production infrastructure.

Example shape:

```json
{
  "creatorWorkspace": {
    "contractVersion": 2,
    "id": "example",
    "artifact": { "directory": "dist", "entry": "index.html" },
    "build": {
      "command": "npm",
      "args": ["run", "build"],
      "environment": ["APP_CONFIG_PUBLIC_URL"]
    },
    "tests": {
      "local": [{ "name": "application", "command": "npm", "args": ["test"] }],
      "live": {
        "preview": "./tests/live.mjs",
        "production": "./tests/live.mjs"
      }
    },
    "deployment": {
      "provider": "@creator-workspace/provider-cloudflare-deployment",
      "profiles": {
        "preview": {
          "configFile": "./wrangler.preview.jsonc",
          "runtimeBindings": { "variables": [], "secrets": [] }
        },
        "production": {
          "configFile": "./wrangler.jsonc",
          "runtimeBindings": { "variables": [], "secrets": [] }
        }
      }
    }
  }
}
```

## Profiles and lifecycle

Application-facing profiles are exactly `preview` and `production`. Trusted automation maps Preview to the Development GitHub Environment/resources and Production to the Production GitHub Environment/resources. Credentials are passed only to the operation that needs them.

The operation sequence is:

1. Run local tests and build in a job without deployment credentials.
2. Inspect and upload the resulting artifact.
3. Enter the protected target GitHub Environment.
4. Revalidate the exact source revision and operation authorization.
5. For package-app Preview, deploy using platform/provider/application code from the exact authorized PR merge revision and trusted profile configuration; only this deployment step receives isolated Development credentials.
6. Run app-owned live tests without deployment credentials.
7. Record a structured result.

The deployment package accepts an already-built artifact. It never invokes an application build or lifecycle hook while deployment credentials are present. For PR Preview, the workflow builds and tests the exact prospective PR merge revision without credentials, then deploys its inspected artifact using platform/provider/application code from that same authorized merge revision. Only the deployment step receives Development credentials; same-repository PR contributors are therefore trusted with isolated Development resources, never Production resources.

Database migrations are explicit plan/apply operations. They are never part of build, deploy, application startup or Preview deployment. Plan is read-only. Apply uses provider-level serialization, transactional migrations and checksums to reject edits to already-applied migrations.

## Provider boundaries

Infrastructure and platform-operation provider packages declare `creatorWorkspaceProvider.contractVersion: 2` and implement the operation-specific adapter API. Generic platform packages load and validate those declared providers but do not import provider SDKs. The Supabase Identity package is a separate browser-side SDK adapter consumed by the Identity capability, not a platform-operation or Worker runtime provider; its existing version-1 metadata is not part of the v2 platform provider loader and should not be mechanically upgraded to v2.

- Cloudflare deployment owns Wrangler configuration/invocation, deployment secrets and Cloudflare deployment metadata.
- Supabase Data owns runtime, user-scoped Data API operations.
- Supabase migration operations live in the dedicated `@creator-workspace/provider-supabase-migrations` package and are not part of runtime data requests.
- Cloudflare Turnstile and AI providers remain host-service adapters used by runtime capabilities.

Provider factories are role-specific because they construct adapters for different execution environments; they are not interchangeable merely because they share the word provider. `createDeploymentProvider()` returns the deployment lifecycle adapter validated for `deploy()`, and `createMigrationProvider()` returns the migration adapter validated for `withLock()`. `createSupabaseIdentityProvider()` creates the browser-side authentication adapter consumed by the Identity capability. None of these is a Worker runtime service factory. `createRuntimeServices()` is reserved for request-time Worker providers: it returns the named host services declared in runtime provider metadata, which the runtime validates and injects into capabilities. Keep each factory's name and return contract aligned with its role rather than wrapping unrelated adapters in a misleading `createRuntimeServices()` API.

## Runtime and capabilities

The runtime reads the application's capability and `runtime.providers` declarations, validates installed package metadata and composes statically imported capability and provider factories. Applications statically import packages for Worker bundling, but do not manually construct provider services or map them to capability service names. Each provider factory receives its declared non-secret configuration, the Worker environment and fetch implementation; it returns only the services declared in provider metadata. The runtime validates provider identity, contract version, factory export and exact service names before injecting those services into capabilities. Each capability receives only the host services named in its `requires` metadata. Duplicate services, missing registrations, mismatched package IDs/versions and undeclared runtime services fail closed.

Idea Garden is the reference implementation: its manifest declares Supabase Data, Cloudflare Turnstile and Cloudflare AI providers; the runtime composes their host services before creating capabilities. Provider-specific environment mapping and lazy resource initialization remain inside the provider packages. Identity Hub remains independent: its central session, encrypted cookie, origin policy and security headers are application-specific request handling, not a capability-composition use case.

Capabilities expose reusable application services. They do not own deployment, GitHub workflow policy or migration execution.

## GitHub deployment workflow reuse

Package-app Preview and Production use policy-specific entry points backed by `.github/workflows/deploy-app.yml`. The reusable workflow owns the trusted event-level deployment pipeline, exact-revision authorization, protected environment, concurrency, credential hand-off and cross-job artifact transfer. The application registry owns application discovery; orchestration owns the canonical application operation sequence and stage contracts. Neither package determines which Git revision is trusted or authorizes a deployment. GitHub invokes the same prepare/deploy/verify workflow stages used by the local CLI. Preview remains split into build, deployment and credential-free live-test jobs: the build uses the exact prospective PR merge revision, and deployment checks out that same authorized merge revision for the CLI, provider implementation and application deployment configuration, stages the validated artifact, and rechecks PR freshness before using Development credentials. Production keeps build, deploy and live verification in one protected Production job so environment approval is not duplicated; it requires exact-commit Main validation and package-contracts, and its source and trusted revisions are the exact validated `main` commit. The migration entry points continue to use their separate reusable migration executor because migration has a distinct operation contract and authorization flow.

## Security invariants

- No secrets in manifests, build output, artifacts, logs or operation results.
- Application build/test/live-test code never receives deployment credentials.
- Package-app Preview deployment code comes from the exact authorized PR merge revision and receives Development credentials only in the deployment step; Development credentials/resources must be isolated and safe for same-repository PR-controlled code. Production deployment code comes from the exact validated `main` revision inside the protected Production environment.
- Runtime bindings are allowlisted by the trusted profile; deployment credentials are never runtime bindings.
- All app-declared filesystem paths are relative and contained; artifact inspection rejects symlinks and prohibited secret/config paths.
- No implicit Production defaults; every deployment/migration selects a profile.
- Preview and Production resources, credentials and runtime bindings remain separate.
- Production deployment requires explicit dispatch confirmation and protected-environment approval.
- Migrations require explicit plan/apply intent; plans do not create schema or ledger objects.
- Live tests verify the deployed source revision, not only URL health.
- Provider errors are normalized and do not expose secret-bearing payloads.

## Current reference applications

- **Identity Hub** demonstrates an independent central identity application, a versioned build artifact, Preview/Production deployments and source-revision-aware live checks.
- **Idea Garden** demonstrates capability composition, app-owned SQL migrations, explicit migration operations, Preview/Production deployment and protected live checks.


## Legacy workspace pipeline retirement boundary

The root-level `projects/`, `capabilities/`, `platform/`, `src/`, `schemas/`, `starter/`, `releases/` and their legacy build/deployment workflows are not part of the package-based application architecture. They remain active for the Home project and the existing workspace portfolio/release process. The current Production portfolio still selects `projects/home`, so removing the legacy Worker, project builder, release automation or Preview cleanup now would break a live deployment path.

Do not create new applications or capabilities in the legacy directories. Retire that system only after Home has been migrated to a package application, the Production portfolio and release-tag flow have been cut over, and no active workflow or documentation references the old project/capability contracts. Until then, keep the legacy implementation isolated and clearly labeled rather than deleting files based on architecture similarity alone.

Local maintainer utilities are kept under `tools/local/`; they are not imported into application packages or deployment workflows.


## Package-owned validation

Each package can declare extra protected repository paths and its own `must`, `browser` and `all` script groups in `creatorWorkspaceValidation`. Package directories are protected implicitly; local `file:` dependencies select transitive dependents. Unknown paths fail safe by selecting every package. The central workflow orchestrates package declarations rather than maintaining a central file registry. Deployment requires exact-commit `must` validation and triggers it if missing; browser validation is an independent tier.
