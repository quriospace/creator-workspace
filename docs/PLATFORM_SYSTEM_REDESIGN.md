# Platform System Redesign — Implementation Plan

**Status:** Implementation is in [PR #64](https://github.com/quriospace/creator-workspace-kit/pull/64). Package-platform validation passed for implementation head `28d7c1717685533e890c8618523f721681260247` ([run 50560087417](https://github.com/quriospace/creator-workspace-kit/actions/runs/50560087417)), including provider tests for staged secret installation and activation rollback. The latest package-platform validation passed for code-complete head `0438e1f07fd1676a27b9d4bb0c4c6d9945f0098c` ([run 50560194811]); no implementation code has changed since that validation. The prior Preview application flow was operator-confirmed functional, but the new staged-publication flow still needs a real Preview run. Production deployment, Production migrations and live Production resource isolation checks remain intentionally unperformed.  
**Baseline:** `main` at `9ce7931c5caae845c9e09bf731bc197689e8b9aa`.  
**Scope:** Replace the current package-based platform operation system as one coordinated change. Do not preserve its v1 internal APIs merely for compatibility.

## 1. Outcome

Build a package-based application operating system in which an application declares the operations it supports and the outcomes it produces, while reusable platform packages execute those operations. GitHub automation owns source-revision checks, authorization, environment selection, concurrency, approval gates and credential delivery. Application packages do not implement Git policy or deployment authorization.

A consumer application must be able to use its own package scripts to invoke supported operations in a predictable way:

- install its dependencies and the required platform operation packages;
- run local tests and build;
- create and inspect a portable build artifact;
- deploy Preview or Production;
- run live tests against Preview or Production;
- plan and apply explicitly requested database migrations to Preview/Development or Production;
- inspect deployment state and obtain structured operation results.

The monorepo remains the development and validation environment. Replacing local `file:` dependencies with published package versions and extracting apps into other repositories are explicitly outside this task.

## 2. Architectural decisions

### 2.1 Responsibility boundaries

| Area | Owns | Must not own |
| --- | --- | --- |
| Application | Product code, dependencies, build scripts, test suites, operation declarations, app-specific live tests, migration files | GitHub authorization, credentials, environment protection, provider installation policy |
| Platform contracts | Versioned schemas, normalized operation inputs/results, provider interfaces, errors, profile vocabulary | Running commands, GitHub API calls, infrastructure SDKs |
| Platform build | Build invocation, output discovery, artifact validation, artifact metadata/packaging | App business build logic, deployment credentials, Git policy |
| Platform deployment | Deployment orchestration, trusted profile resolution, provider selection, deploy/status/rollback contract | Provider-specific CLI/API implementation, GitHub authorization |
| Platform testing | Local test orchestration, live-test discovery/execution, normalized reports | App-specific assertions, deployment authorization |
| Platform migrations | Migration discovery, validation, planning, execution, locking/ledger contract | Application SQL, implicit migration during deploy/build |
| Platform CLI | Command parsing and dispatch to operation packages | Duplicated lifecycle logic or provider implementation |
| Runtime | Request-time capability composition, host-service injection and shared request/security mechanics | Build/deploy/migrate/test orchestration |
| Providers | Concrete infrastructure and host-service adapters | Application policy, GitHub workflow policy |
| GitHub automation | Exact revision, permissions, approvals, protected environments, concurrency, secrets, workflow orchestration | Parsing application-specific build internals or reimplementing platform operations |

Git/GitHub operations remain outside the platform package family. Do not create a platform Git package.

### 2.2 Package layout

Create independently consumable packages under the existing platform namespace:

```text
packages/
  platform/
    contracts/
    build/
    deployment/
    testing/
    migrations/
    cli/
  runtime/
  apps/
  capabilities/
  providers/
```

Each leaf is a real package with a root public API, package metadata, tests and a clear dependency boundary. No consumer imports implementation subpaths. Avoid a generic `utilities` package: each helper lives with the responsibility that owns its invariant.

Keep `packages/runtime` cohesive for this implementation. Its manifest-driven capability composition and request-time security functions form one runtime responsibility; splitting it now would create artificial package boundaries.

### 2.3 Compatibility and transition

- Replace the existing `@creator-workspace/platform` v1 lifecycle API and CLI rather than maintaining two parallel implementations.
- Migrate both current package applications and every package provider/workflow consumer in the same implementation commit.
- Do not leave compatibility wrappers, duplicate verification paths or dead v1 modules unless a concrete in-repository consumer requires a short, documented transition.
- The legacy workspace/project pipeline is not part of this redesign. Do not alter its workflows, scripts, release process, or runtime as part of this work.
- Existing PR #58 is independent and must not be edited, rebased, closed or merged by this task. This PR starts from `main`.

## 3. Contracts and operation model

### 3.1 Application declaration

Replace the lifecycle-hook-centric v1 declaration with a versioned declarative operation contract in each app's `package.json` (or a dedicated app config referenced by it, if schema readability requires that). The declaration describes:

- stable app ID and contract version;
- artifact output directory and entry/metadata;
- build command and required non-secret build configuration;
- local test commands and test groups;
- live-test entry points and supported targets;
- deployment provider and provider-owned config references;
- supported deployment profiles: `preview` and `production`;
- migration provider, schema and migration directory where applicable;
- runtime capability declarations, unchanged in purpose.

The contract must distinguish declarations from trusted execution inputs. It must never contain credentials. It must not let an app choose arbitrary GitHub environments or map Preview to Production resources. Worker source directories that Wrangler packages are declared explicitly as `deployment.sourceDirectories`; these are validated and symlink-scanned as part of the build/deploy artifact boundary.

Prefer predictable npm scripts in each application, for example:

```json
{
  "scripts": {
    "test": "cw test",
    "build": "cw build",
    "deploy:preview": "cw deploy --profile preview",
    "deploy:production": "cw deploy --profile production",
    "test:live:preview": "cw test:live --profile preview",
    "test:live:production": "cw test:live --profile production",
    "migrate:preview:plan": "cw migrate plan --profile preview",
    "migrate:preview": "cw migrate apply --profile preview",
    "migrate:production:plan": "cw migrate plan --profile production",
    "migrate:production": "cw migrate apply --profile production"
  }
}
```

Scripts may differ when an operation is unsupported; unsupported operations must fail with a clear contract error rather than silently succeeding or guessing.

### 3.2 Profiles and environments

Standardize app-facing profiles to `preview` and `production`. Resolve profile-to-infrastructure mappings only from trusted workflow/runtime configuration. Preview maps to Development infrastructure and credentials; Production maps to Production infrastructure and credentials. Do not expose database environment aliases as an app-defined profile.

Each profile resolution returns a validated, immutable operation context with application identity, target profile, source revision, provider configuration, allowed bindings and a credential reference/explicitly injected environment. Secrets are supplied only to the operation that requires them.

Build and tests that execute application-controlled code run without deployment credentials. Credentialed deployment uses a previously built and inspected artifact plus trusted platform/provider code. Never rerun application build/lifecycle scripts inside the credentialed deployment stage.

### 3.3 Operation results

Every operation returns a stable structured result with at least: operation ID, application ID, operation kind, profile (where relevant), source revision (when known), start/end timestamps, status, artifact/deployment/migration references as applicable, normalized diagnostics and machine-readable failure category. CLI output is human-readable by default and supports a machine-readable JSON mode. Results must not contain secret values.

## 4. Platform package responsibilities and source migration

### 4.1 `@creator-workspace/platform-contracts`

Own the complete platform-wide public contract surface: versioned application/provider manifests, profiles, normalized operation kinds, operation requests/contexts/results, artifact descriptors, provider interfaces, diagnostics and typed platform errors. Export runtime validators and TypeScript declarations from the package root. This package is the only shared contract dependency; operation packages and providers must not invent parallel envelopes or incompatible provider method shapes.

Re-home and redesign:
- `packages/platform/src/manifest.mjs` -> application and provider contract modules;
- shared path/identifier/version validation currently spread across `manifest.mjs`, `migrations.mjs` and `utilities.mjs`;
- the public TypeScript declarations currently in `packages/platform/index.d.ts`.

The contracts package must not import Node process execution, Wrangler, Supabase or application code. Runtime provider declarations are distinct from operation providers: `creatorWorkspace.data.provider` identifies the request-time data adapter; `creatorWorkspace.deployment.provider` and `creatorWorkspace.migrations.provider` identify operation-time adapters.

### 4.2 `@creator-workspace/platform-build`

Own build execution, output path containment, artifact inspection, prohibited-file/symlink checks, deterministic artifact metadata and optional archive creation/verification.

Re-home and redesign:
- build orchestration currently in `packages/platform/src/lifecycle.mjs`;
- artifact inspection and path safety currently in `packages/platform/src/utilities.mjs`;
- app-specific build scripts remain in each app's `scripts/build.mjs`.

The build package invokes only the declared application build command and validates the resulting artifact. It must not deploy or run migrations.

### 4.3 `@creator-workspace/platform-deployment`

Own deployment orchestration, trusted profile resolution, provider contract validation/loading, deployment state/status and rollback interfaces. Provider-specific deployment details remain in provider packages.

Re-home and redesign:
- `packages/platform/src/deployment.mjs` -> provider resolution and deployment orchestration;
- provider loading and dependency preparation currently mixed into deployment code;
- `packages/providers/cloudflare-deployment` -> concrete Cloudflare adapter, updated to the new provider contract.

The Cloudflare adapter owns Wrangler configuration and invocation, secret upload, runtime binding allowlists, deployment URL/revision metadata and Cloudflare-specific status/rollback support. It must reject attempts to publish CI/deployment credentials as runtime bindings. Core deployment must not import Wrangler or Cloudflare types.

### 4.4 `@creator-workspace/platform-testing`

Own test command discovery/execution, test groups, local test reports, live-test target resolution and normalized results.

Move generic test orchestration here. App-specific live assertions become application-owned test files (not generic lifecycle hooks). Remove duplicated `verify()` logic from application lifecycle files and workflow YAML. A successful deploy is not considered live-verified until the declared live-test suite passes.

### 4.5 `@creator-workspace/platform-migrations`

Own all database-independent migration semantics: discover SQL files, validate naming and numeric order, reject symlinks, compute checksums, compare source files with the applied ledger, detect missing/modified migrations, produce read-only plans, sequence pending migrations and normalize results. Migration remains an explicit operator action and is never automatically run by build, deploy, application startup or Preview deployment.

The provider owns only database-specific mechanics behind the shared `MigrationProvider` interface:
- open and close the PostgreSQL connection;
- acquire/release the schema-scoped advisory lock;
- read the migration ledger;
- create the schema/ledger table during apply (never during plan);
- execute one supplied migration and persist its version/checksum atomically.

The v2 provider contract is `withLock({ connectionString, schema, mode }, operation)`; the callback receives a session with `readApplied()` and `applyMigration(migration)`. It must not discover files, determine migration order, calculate checksums, decide what is pending or implement generic source/ledger reconciliation.

Re-home:
- `packages/platform/src/migrations.mjs` -> generic orchestration in `platform-migrations`;
- the PostgreSQL-specific connection/locking/ledger/transaction implementation -> `provider-supabase-migrations`;
- app-owned SQL remains in `packages/apps/idea-garden/database/migrations`.

Keep the migration provider separate from `provider-supabase-data`, which is the runtime Supabase Data API adapter. Do not duplicate runtime Data API logic in the migration provider.

### 4.6 `@creator-workspace/platform-cli`

Own only CLI parsing, help, validation of command syntax and dispatch. It must not own operation logic. Keep a `cw` executable and a documented package-local invocation. Remove the old `creator-platform` executable unless a concrete repo consumer needs an explicit transition alias.

## 5. Runtime, applications and providers

### Runtime
Keep the existing runtime composition API cohesive and independent from platform build/deployment/testing/migration packages. Review `manifest-runtime.mjs`, `capability-runtime.mjs`, `turnstile-gate.mjs` and `version.mjs` for consistency with the new shared contract definitions. Runtime may consume contracts, but it must not import operation executors.

### Applications
- Keep application product code, `scripts/build.mjs`, SQL migrations and tests in the app packages.
- Replace `platform/lifecycle.mjs` with declarative operation metadata and app-specific test modules.
- Identity Hub declares build, local tests, Preview/Production deployment and live tests.
- Idea Garden declares build, local tests, Preview/Production deployment, live tests and explicit migration plan/apply.
- Ensure source revision is embedded and verifiable for every deployed app, including Identity Hub; the current Identity Hub health response does not expose a revision, unlike Idea Garden's stronger verification path.
- Keep the app builds independently runnable without invoking deployment.

### Providers and capabilities
- Update all package provider manifests and entry points to the new provider contract.
- Keep Cloudflare Turnstile and AI host-service adapters separate from Cloudflare deployment.
- Keep Supabase identity and runtime data adapters separate from migration execution.
- Preserve existing capability APIs unless the new contract requires a focused update; do not mix operation orchestration into capabilities.
- Keep all provider-specific settings opaque to generic platform packages and validate them inside the provider.

## 6. GitHub automation

Update only package-based automation:
- `.github/workflows/validate-package-platform.yml`
- `.github/workflows/deploy-app-preview.yml`
- add a package Production deployment workflow (do not repurpose the legacy `deploy-production.yml`);
- `.github/workflows/migrate-app.yml`.

Workflows become thin orchestrators:
1. authorize the actor/dispatch and validate the requested application/profile;
2. pin the exact source revision and required validation checks;
3. install dependencies and run tests/build without deployment credentials;
4. upload the inspected artifact;
5. enter the protected GitHub Environment and acquire the appropriate concurrency group;
6. revalidate source/profile freshness immediately before the credentialed operation;
7. invoke the CLI against the artifact using trusted platform/provider code;
8. run the declared live tests and publish one structured workflow result.

Preview and Production must use distinct GitHub Environments, infrastructure resources, credentials, runtime bindings and concurrency policies. Production requires explicit dispatch confirmation and protected-environment approval. A migration dispatch requires explicit confirmation, profile selection and a plan review; Production migration cannot be triggered by a Preview or PR command. GitHub Actions owns authorization and approval; platform packages enforce operation contracts and fail-closed profile/provider validation.

Avoid PR conversation comments as progress updates. A workflow may publish one result for an actual user-requested deployment, but routine implementation progress belongs in the PR description.

## 7. Security and reliability invariants

- No secrets in manifests, artifacts, build output, logs, operation results or browser assets.
- Application build, test, live-test and dependency-installation code never receives deployment credentials. Preview deployment code from the authorized PR merge revision does execute with Development credentials in the deployment step; Production deployment code comes from the validated `main` revision inside the protected Production environment.
- No provider can expand the declared runtime binding allowlist.
- Every path from app declaration to filesystem access is normalized and contained; reject symlinks and traversal at every existing path component, including artifact directories/entries, live-test modules, deployment configs, deployment source directories, migration directories/files, and Wrangler main/assets/blob paths referenced by the deployment config.
- Every operation explicitly selects a profile; no implicit Production defaults.
- Preview never resolves Production resources or credentials.
- Production deployment is approval-gated and source-freshness checked immediately before deploy.
- Migration plan and apply are separate; apply requires explicit operator intent and database-level serialization.
- Migration checksums detect edits to applied migrations.
- Live tests verify the deployed revision, not merely a healthy URL.
- Provider errors are normalized and do not leak credentials or raw secret-bearing payloads.
- Runtime capability service injection remains narrow and fail-closed.
- Operation execution is idempotent where practical and concurrency-safe where shared resources are mutable.

## 8. Implementation sequence (one implementation commit)

The plan is committed first. The complete implementation is then accumulated and committed once as a single cohesive change.

1. **Contracts and dependency graph:** implement v2 declarations, schemas, profile/context/result contracts and package dependency rules.
2. **Operation packages:** implement build, deployment, testing and migration packages with focused unit/contract tests.
3. **Providers:** migrate Cloudflare deployment and Supabase migrations to their provider contracts; retain runtime provider boundaries.
4. **CLI:** add the thin `cw` dispatcher and app npm scripts.
5. **Applications/runtime:** migrate both apps, tests and runtime integration; remove v1 lifecycle hooks and duplicate verification.
6. **Automation:** migrate package validation, Preview, Production and migration workflows to the new operation APIs; preserve legacy workflow files.
7. **Documentation:** update package architecture, app operations, deployment/migration procedures, security boundaries and contributor/session guidance.
8. **Validation:** run all available package unit/contract tests, independent app builds, workflow lint/policy tests and GitHub Actions checks. Report any unavailable external Preview/Production/database operation as unperformed; do not substitute assumptions for validation.

## 9. Acceptance criteria

- All six platform packages have clear root exports, package metadata, focused tests and no circular dependencies.
- The contracts package is the full typed/runtime contract layer for operations, artifacts, contexts/results, diagnostics, errors and deployment/migration/runtime provider interfaces.
- Applications can independently invoke every declared local operation through npm scripts.
- Preview/Production deployment, live tests and migrations use explicit profiles and normalized operation results.
- Generic platform packages contain no Cloudflare/Wrangler or Supabase-specific implementation.
- Application lifecycle hooks are no longer the generic orchestration mechanism.
- Workflows do not duplicate build, deploy, migration or live-test implementation.
- Preview and Production authorization, credentials and resource isolation are fail-closed.
- Runtime remains request-time only and does not depend on platform executors.
- Existing package apps and provider packages are migrated together; no dead parallel v1 path remains.
- The legacy project pipeline and PR #58 are unchanged by this branch.
- Documentation and PR checklist reflect actual implementation and validation state.
- No deployment, migration or Production resource mutation is performed merely to validate code unless separately and explicitly authorized.

## 10. Explicit non-goals

- Publishing packages or replacing monorepo `file:` dependencies.
- Extracting applications into independent repositories.
- Rewriting the legacy project/runtime pipeline.
- Adding a platform Git/GitHub package.
- Rebuilding application product features unrelated to platform operation contracts.
- Enabling Production AI or changing AI cost-control policy.
- Running live Production deployments or database migrations as part of automated validation.


### Resource model decision

The v2 application contract declares request-time providers under `runtime.providers`, deployment under `deployment`, and migration execution under `migrations`. These sections have distinct consumers and validation. Runtime provider declarations name a package and non-secret provider configuration; provider factories map that configuration to host services. A second normalized `resources` layer would duplicate provider/schema/path fields without a cross-provider resource relationship to normalize. Defer that abstraction until an application declares multiple independently provisioned resource kinds or providers need shared resource references.

### Runtime composition follow-up

Idea Garden now uses the runtime as the composition boundary: its application manifest selects the Data, Turnstile and AI providers; statically imported provider packages expose a validated `createRuntimeServices` factory; and the runtime checks each provider's declared service set before injecting those services into the declared capabilities. Application request handlers, authentication policy, AI prompt construction and feature-specific configuration remain application-owned. Identity Hub remains independent because its central identity session and cookie-security behavior is not a capability-composition use case.


### Package naming decision

Keep the existing Supabase package names in this v2 implementation. Renaming both packages and their directories now would change dependency specifiers and imports across application manifests, capabilities, tests and documentation without changing the provider boundary. Revisit the more explicit `provider-supabase-data-api` and `provider-supabase-postgres-migrations` names as a dedicated package-identity migration before publication or repository extraction, with a compatibility window if external consumers exist.


### Workflow binding configuration

Application selection is now package-contract driven and the workflow no longer hard-codes a list of eligible application paths. Runtime binding values still use the existing explicit Development/Production GitHub environment variable and secret names for Idea Garden and Identity Hub. Do not infer that the environment-value registry is fully generic: migrating it to a single application-keyed secret/variable map requires a coordinated GitHub Environment settings change, so it is intentionally not silently substituted in this PR.


## Implementation status

The package-based platform redesign is implemented in PR #64. Package-platform validation passed for implementation head `28d7c1717685533e890c8618523f721681260247` ([run 50560087417](https://github.com/quriospace/creator-workspace-kit/actions/runs/50560087417)): platform, provider, runtime/capability, workflow-policy and application tests passed, as did both application builds. The Cloudflare provider stages secret-bearing Workers with public entry points disabled, installs secrets, then activates the original config; activation failure triggers an unpublished redeploy, with a critical operator warning if rollback also fails. This staged-publication sequence still needs a real Preview deployment to verify Wrangler/Cloudflare behavior. Identity Hub's earlier Preview deployment and live test succeeded ([run 50557966677](https://github.com/quriospace/creator-workspace-kit/actions/runs/50557966677)); the operator confirmed that application flow is functional. The report job in [run 50559037457](https://github.com/quriospace/creator-workspace-kit/actions/runs/50559037457) failed with HTTP 403. Its token had `Issues: write` but not `Pull requests: write`, because the `issue_comment` workflow was loaded from `main`, whose copy did not yet include the PR-branch permission change. A new Preview command after merge is required to verify the updated permission. No Production deployment or migration has been performed. Development/Production protection and resource isolation still require final operator verification.
