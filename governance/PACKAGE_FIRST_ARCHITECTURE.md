# Package-First Platform Architecture

**Status:** Proposed target architecture  
**Scope:** Architecture and migration direction only. This document does not change the current build, release, runtime, or deployment implementation.

## 1. Executive summary

Move to a **package-first architecture** in which every independently owned and versioned unit is a package. Applications, reusable libraries, platform components, developer tooling, and provider adapters use the same package identity, metadata, dependency, and release conventions.

The Creator Workspace Kit becomes the **platform infrastructure** that allows those packages to build, compose, run, and deploy together consistently. It is not the exclusive owner or publisher of reusable functionality, and packages must not need to clone or execute the kit repository to work.

The terms *project* and *capability* describe useful roles in the current implementation, but they should stop defining separate distribution and versioning systems. Their responsibilities map to package types instead:

- A current project becomes an **application package**.
- A current capability becomes a **library package** or, where appropriate, a **service package**.
- Platform runtime and contracts become **platform packages**.
- Build, test, release, and deployment utilities become **tooling packages** and **provider-adapter packages**.

A package can be created by any team or application owner. Reusable functionality is not something only the kit can provide. When an application contains a genuinely reusable component, its owner can extract that component into a separately owned library package with a public contract and independent lifecycle.

This is a target architecture, not a claim that the existing repository has already migrated. The current `projects/`, `capabilities/`, registries, release requests, and custom tag conventions remain in place until migration work replaces them deliberately.

## 2. Goals and non-goals

### Goals

1. Establish one package model for all independently owned, versioned units.
2. Allow applications and libraries to be created, owned, released, and distributed independently of the kit.
3. Use npm-compatible package metadata, semantic versions, dependency declarations, lockfiles, and registry distribution rather than maintaining separate project and capability versioning systems.
4. Make each application independently installable, buildable, testable, runnable, and deployable.
5. Provide shared platform contracts and tooling for consistent package composition and operations.
6. Separate reusable functionality from platform governance, authorization, and secrets.
7. Support both standalone repositories and a monorepo development experience without making repository layout part of the package contract.
8. Migrate incrementally, preserving working applications and release history until replacements are proven.

### Non-goals

- Turning every function or folder into its own package. A package boundary has real ownership, compatibility, dependency, and maintenance costs.
- Making every package public. Packages may be private, internal, or unpublished application artifacts.
- Requiring every package to run inside one shared Worker or one hosting provider.
- Making npm the deployment control plane, secrets store, approval system, or runtime.
- Requiring all packages to be authored in this repository.
- Migrating the current implementation as part of this architecture-documentation change.

## 3. Package model

A package is the unit of identity, ownership, dependency declaration, release, and distribution. It has a stable name, its own semantic version, declared interfaces and dependencies, build/test expectations, and an independently understandable lifecycle.

Package roles describe what a package provides. They do not create separate registries or versioning systems.

| Package role | Responsibility | Illustrative examples |
| --- | --- | --- |
| **Application** | A complete user-facing product or deployable application. Owns its domain behaviour, UI, assets, tests, and application configuration. | Idea Garden, Home, a future creator product |
| **Library** | Reusable client or server functionality consumed by other packages through supported APIs. | Analytics, scheduling, data access, content processing |
| **Service** | A separately deployable or runtime-hosted service with a defined API and operational boundary. | A background processing service or shared API |
| **Platform** | Shared contracts, runtime composition, request context, routing primitives, and common infrastructure. | Platform contracts and runtime |
| **Tooling** | Build, test, package, release, scaffolding, and developer workflows. | Build tools, package validation, project scaffolding |
| **Adapter** | A provider-specific implementation behind a provider-neutral contract. | Cloudflare deployment adapter, Supabase adapter |

These roles may have different required metadata and lifecycle steps, but they use the same package identity and versioning conventions.

### Package ownership and extraction

- Any package owner can publish a reusable library. The kit does not grant capability status or act as the exclusive source of reusable functionality.
- A library extracted from an application must have a deliberate public API, independent tests, documentation, dependencies, and version policy.
- Extraction is warranted when there is actual reuse, separate ownership, or a meaningful compatibility boundary—not merely because code could theoretically be reused.
- Applications may consume libraries; libraries may consume other libraries; platform and tooling packages may support both.
- Application-to-application implementation dependencies are not a default composition mechanism. Shared behaviour belongs in a library or an explicit service API.
- A package can live in its own repository or in a monorepo. Consumers depend on the package contract, never on another package's relative source paths or repository layout.

## 4. Package metadata, versioning, and distribution

### npm as the package distribution and versioning standard

Use standard npm package metadata and semantic versioning for package identity and dependency management:

- A package has a canonical package name and a `MAJOR.MINOR.PATCH` version.
- Package dependencies are declared using standard dependency fields and supported version ranges.
- Each application has a lockfile that records the resolved dependency graph used for a reproducible build.
- Published package artifacts are consumed from an npm-compatible registry. Private packages remain private; an application package does not have to be publicly discoverable.
- Package releases are independent. Releasing one library does not require releasing every application that consumes it.
- Breaking public API changes require a major version; backward-compatible functionality uses minor versions; compatible fixes use patch versions.

The package registry distributes package artifacts. It does not decide whether a package is trusted, whether a release is approved for Production, or whether a deployment is authorized.

### Git remains source control; Git tags are not a second version authority

Git remains the source-of-truth for source history, reviews, and changes. npm owns the package's published version and distribution identity.

A separate custom Git release-tag system is not required merely because a package has a version. A Git tag may be retained as a convenience or release marker, but it must not become a second, independently maintained version authority.

For every published artifact, preserve verifiable provenance linking:

- Package name and version.
- Immutable package artifact identity or integrity digest.
- Exact source repository and commit.
- Build workflow and relevant build inputs.
- Dependency lockfile and resolved dependency information.
- Publisher identity and release event.

This provides the ability to identify and investigate the exact source and build behind a deployed package without maintaining custom project/capability tag formats. If provenance cannot reliably identify the source commit and artifact, improve that release pipeline rather than assuming a Git tag alone proves the artifact's contents.

### Package version versus deployment artifact

A package version identifies a released package. A deployment artifact is the immutable output of building a specific package version and dependency graph for a target environment.

Record the artifact digest and the complete resolved dependency set for each deployment. Do not assume that a package version alone identifies a deployed application if build-time configuration, generated assets, or runtime composition can change the result.

### Package metadata beyond package.json

`package.json` should remain the standard package identity, version, dependency, script, and entry-point metadata. The platform may define a small, versioned metadata contract for information npm does not model adequately, such as:

- Package role and platform contract version.
- Application entry points and portable build artifact contract.
- Runtime exports, service registrations, or route declarations.
- Build-time versus runtime dependency classification.
- Deployment requirements and supported environments.
- Compatibility declarations and required platform features.

Do not duplicate standard npm fields in a second manifest. Keep platform-specific metadata minimal, validated, and documented. The exact schema and naming are implementation decisions for a later design task.

## 5. Dependency and runtime composition

### Dependency types

The platform must distinguish at least:

1. **Build dependencies:** tools and packages required to produce an artifact.
2. **Runtime dependencies:** packages or services required when the application executes.
3. **Optional integrations:** dependencies enabled only when a package explicitly opts in.
4. **Platform contracts:** APIs or runtime interfaces that packages must implement or consume.

A package should declare what it needs and why. The build system should resolve dependencies using standard package-manager behaviour and a lockfile, then validate platform-specific compatibility rules.

### Composition rules

- Applications consume library APIs, not library source files.
- Libraries expose stable, documented entry points and avoid leaking provider-specific implementation details unless the package is explicitly an adapter.
- Platform packages define the contracts and composition mechanisms; they should not absorb application-domain logic.
- Services are consumed through explicit API contracts and operational boundaries, not by importing another application's internals.
- The platform composes only the runtime packages required by an application and its declared dependency closure.
- Composition must not silently substitute a different package version from the one resolved by the application's lockfile or deployment record.

### Multiple versions and runtime isolation

npm can resolve multiple versions in a dependency graph. That does **not** prove that multiple versions can safely coexist in one application runtime.

The platform must define how package identity, service registrations, routes, shared state, and singleton resources behave when versions differ. If two versions cannot safely coexist, fail validation with an actionable conflict rather than silently choosing one. Side-by-side execution requires explicit namespacing and isolation for routes, services, state, and resources.

Do not build a custom universal runtime version resolver prematurely. First define the actual runtime composition model and prove it with representative packages.

## 6. Application package contract

An application package owns the complete application experience and must be independently operable.

At minimum, an application package should define:

- Its package identity, version, ownership, and supported platform contract.
- Its source, assets, dependencies, and environment configuration.
- Its build and test commands.
- A portable build output contract, including static assets and any server entry or service artifact.
- Runtime dependencies and supported interfaces.
- Deployment configuration for the environments it opts into.
- Operational health checks and any required resources.
- Documentation for local development, build, test, and deployment.

An application must be able to:

1. Install dependencies from its own repository.
2. Build and test without cloning the kit repository.
3. Run locally with documented configuration.
4. Produce a portable artifact with no dependency on workspace-specific source paths.
5. Deploy through the shared deployment interface or a compatible implementation.
6. Pin and deliberately upgrade its dependencies.
7. Continue operating without an undocumented dependency on another application.

The kit may provide optional templates, SDKs, runtime packages, build tools, and hosted services. It must not become a hidden source-code dependency of the application.

## 7. The kit as platform infrastructure

The kit provides the shared infrastructure and conventions that make independently owned packages interoperable.

### Platform foundation

- Versioned provider-neutral contracts.
- Runtime composition and dependency injection.
- Request context, routing primitives, error conventions, and service lifecycle.
- Package metadata validation and compatibility checks.
- Observability interfaces and shared operational conventions.
- A clear portable application artifact contract.

The platform foundation should remain small and stable. It should not become the home for every reusable product feature.

### Shared developer tooling

- Package scaffolding and extraction helpers.
- Build and test orchestration.
- Dependency and lockfile validation.
- Package publishing and provenance generation.
- Local development and integration workflows.
- Reusable CI workflows where appropriate.

Tooling should be usable from an independent package repository. It may be distributed as npm packages, GitHub reusable workflows, or other suitable artifacts; not every infrastructure component needs to be an npm runtime dependency.

### Runtime hosting

The platform may offer a common runtime that composes compatible application and library packages. Applications that do not need that runtime should remain free to use another supported runtime or host.

Shared runtime use is an integration choice with explicit contracts—not a requirement that every application be deployed into one monolithic Worker.

## 8. Build and deployment architecture

Build and deployment are platform tooling, not application capabilities that each project must reinvent.

### Build

A provider-neutral build interface should:

1. Read the application's package metadata and lockfile.
2. Install or resolve its declared dependencies reproducibly.
3. Validate package and platform compatibility.
4. Build the application independently.
5. Produce a portable artifact and machine-readable build metadata.
6. Record source commit, package versions, dependency graph, and artifact digest.
7. Run applicable package and application checks.

The workspace may orchestrate several packages for integration, but the application build itself must not require workspace-specific source imports.

### Deployment packages and adapters

Separate the deployment contract from provider-specific implementation. A future package split could include:

- A provider-neutral deployment interface and CLI.
- A Cloudflare deployment adapter.
- Additional provider adapters only when there is a real requirement.

The interface owns common operations such as build artifact handoff, deploy, status, and rollback contracts. The adapter owns provider-specific resource and API details.

Preview and Production are **environments**, not separate package types or deployment capabilities. A project opts into the environments it needs and declares non-secret deployment configuration, such as its Worker identity and hostname intent.

For Cloudflare, one application can own its own Preview and Production Worker and hostname configuration. The exact URL and custom-domain mapping is provider-specific and belongs in the adapter configuration, not in application source code.

### Deployment security and authority

- Application manifests may declare intent, but never contain deployment credentials.
- Secrets and provider credentials are supplied by trusted CI environments or a centrally managed secret system.
- Pull-request-controlled code must not receive Production deployment credentials.
- Production deployment authorization, approvals, and environment protections remain centrally governed.
- Build and deployment logs must identify the source commit, resolved package versions, artifact digest, environment, and deployment result.
- Rollback must identify and redeploy a previously recorded immutable artifact rather than rebuild arbitrary old source with today's dependencies.

## 9. The control plane stays governed

Not every centralized responsibility should become an installable package or application library.

The platform should decentralize reusable functionality while keeping privileged governance centralized.

| Concern | Target ownership |
| --- | --- |
| Package source and ownership | Individual package owner and source repository |
| Package versions and distribution | npm-compatible registry and package release pipeline |
| Dependency graph | Package manager lockfile plus platform compatibility validation |
| Build and test tooling | Shared, reusable developer tooling |
| Runtime contracts and composition | Platform packages |
| Provider-specific infrastructure | Adapter packages and provider accounts |
| Application deployment intent | Application package metadata |
| Deployment execution | Shared deployment tooling and provider adapter |
| Production authorization and approvals | Central control plane / protected CI environments |
| Secrets and privileged credentials | Central secret management and trusted CI |
| Package discovery/catalogue | Registry metadata or a lightweight catalogue; not a mandatory central source tree |
| Cross-package policy and standards | Platform governance |

The control plane may use registries, APIs, GitHub workflows, and infrastructure state. It must not become a central source-code dependency or a bottleneck that requires every package to be implemented inside the kit.

## 10. Security, trust, and operational boundaries

- Package installation is not proof that a package is trusted. Publication permissions, provenance, dependency review, and supply-chain policy remain necessary.
- A package's declared metadata is input to validation, not authority to grant itself credentials or Production access.
- Build scripts from untrusted pull requests must run without privileged deployment credentials.
- Runtime libraries receive only the bindings and permissions required by their declared role.
- Provider credentials, service-role keys, and secrets never enter browser bundles or published public package artifacts.
- Applications remain responsible for their domain-level authorization and data access policy. Shared platform authentication primitives may be provided, but a generic platform login does not replace application authorization or database row-level security.
- Shared services must document availability, data ownership, tenancy, quotas, failure modes, and lifecycle expectations.
- A shared service is an operational dependency. Extracting source into a package does not eliminate its availability or security boundary.

## 11. Migration from the current repository

Migration should be incremental. The current implementation has useful independent project builds, opt-in capability packages, runtime composition, release validation, and protected deployment workflows. Preserve those working properties while replacing the separate project/capability model.

### Goal 1 — Prove the package boundary

Use one existing application and one genuinely reusable library to prove the target contract end to end.

- Choose an existing application as the pilot; Idea Garden is a candidate.
- Identify one real reusable unit with a clean API and extract it into a separately versioned library package.
- Give both packages standard package identity, versions, dependencies, scripts, documentation, and tests.
- Publish or otherwise distribute the library through an npm-compatible registry and consume it as a normal package dependency.
- Build and test the application independently from its own repository boundary.
- Verify the application can be built without importing kit source or using workspace-relative paths.
- Record source commit, package version, lockfile, artifact digest, and dependency graph.
- Document what still requires platform support and what is genuinely independent.

**Exit criteria:** the application installs the library through its declared package dependency, builds and tests independently, and produces a portable artifact. The exercise must expose real contract gaps before broad migration begins.

### Goal 2 — Define and standardize the package contract

- Define package roles and the minimal shared metadata contract.
- Define public exports, build outputs, test expectations, and compatibility declarations.
- Define package naming and npm scope/registry policy.
- Define versioning, deprecation, provenance, and release policy.
- Define build-time versus runtime dependency handling.
- Define repository ownership and monorepo support without making either mandatory.

### Goal 3 — Migrate current applications and reusable functionality

- Map current projects to application packages.
- Map current capabilities to library or service packages based on actual responsibility.
- Allow application owners to extract new libraries without kit-specific promotion.
- Replace project/capability registries only when package discovery and dependency resolution are proven.
- Preserve existing application behaviour and release provenance throughout migration.

### Goal 4 — Standardize runtime composition

- Define how applications declare runtime dependencies.
- Define service registration, route ownership, lifecycle, and isolation.
- Resolve package dependency closure from lockfiles and validated metadata.
- Reject incompatible runtime combinations explicitly.
- Prove independent local execution and integration composition.

### Goal 5 — Standardize build, release, and deployment

- Provide reusable build/test tooling for independent repositories.
- Publish packages with verifiable source-to-artifact provenance.
- Define provider-neutral deployment contracts and provider adapters.
- Give applications independent Preview and Production deployment ownership where appropriate.
- Centralize approvals, secrets, and privileged resource provisioning.
- Support immutable artifact promotion and rollback.

### Goal 6 — Retire legacy mechanisms

Only after all consumers have migrated:

- Remove separate project and capability version/tag authorities.
- Retire legacy registries and custom release-request formats that no longer serve a purpose.
- Remove workspace-specific build assumptions.
- Keep a compatibility and migration guide for existing consumers.
- Verify standalone package operation before deleting legacy paths.

## 12. Decisions intentionally left open

The following require focused design decisions and should not be guessed during the initial migration:

1. **Registry and namespace:** public npm, private npm organization, GitHub Packages, or a combination; final package scope and naming policy.
2. **Package metadata schema:** exact platform metadata file, schema versioning, and validation.
3. **Repository strategy:** separate repository per package versus monorepo for selected related packages. Both must produce the same package contract.
4. **Application distribution:** whether application packages are published as private npm artifacts, distributed as source repositories, or both.
5. **Runtime composition:** shared Worker versus independent application Workers, and which package types can be composed into each.
6. **Server library model:** bundled library, runtime service, or separately deployed service depending on lifecycle and isolation needs.
7. **Compatibility policy:** platform contract support windows, peer dependencies, and rules for multiple versions in one runtime.
8. **Provenance implementation:** attestation format, signing, artifact retention, and verification policy.
9. **Deployment interface:** exact API/CLI and Cloudflare adapter contract, including resource provisioning and rollback.
10. **Central catalogue:** whether a lightweight discovery catalogue is useful without becoming a mandatory package registry or release authority.

These decisions should be resolved only when the pilot or a concrete consumer requirement makes them necessary.

## 13. Architectural principles

1. **Packages are the universal unit; package roles describe purpose.**
2. **Any owner can create and publish reusable functionality.**
3. **The kit enables interoperability; it does not own the entire ecosystem.**
4. **npm handles package versions and distribution; Git handles source history; provenance links source to artifacts.**
5. **A package version is not the same thing as a deployed artifact.**
6. **Independent means independently buildable, testable, and deployable—not merely stored in a separate directory.**
7. **Runtime compatibility must be explicit; npm's ability to install versions does not guarantee safe runtime coexistence.**
8. **Decentralize functionality, not privileged governance or security authority.**
9. **Prefer standard package tooling over custom registries and release machinery unless a proven platform requirement justifies custom behaviour.**
10. **Migrate by proving one real application/library pair before redesigning the entire workspace.**


## 14. Per-application Workers and pull-request Previews

The preferred deployment topology is **one independently deployed Production Worker per application**, with branch/PR Previews isolated from that application's Production Worker.

### Hostname convention

For an application whose Worker name is `ideagarden`:

- **Production:** `ideagarden.quriospace.workers.dev`
- **Pull request 1 Preview:** `pr1-ideagarden.quriospace.workers.dev`
- **Pull request 2 Preview:** `pr2-ideagarden.quriospace.workers.dev`

The pattern generalizes to each application: one stable Production Worker name, and a Preview alias that identifies the pull request followed by the application Worker name.

Cloudflare's workers.dev hostname is formed as `<worker-name>.<account-subdomain>.workers.dev`. Cloudflare Worker Previews use the form `<preview-name>-<worker-name>.<account-subdomain>.workers.dev`; this matches the desired hostname shape when the preview alias is `pr<number>` and the application Worker name is stable. The deployment implementation must explicitly configure or derive that PR-number alias from the GitHub pull request. If the selected Cloudflare Preview workflow cannot provide that alias directly, use a documented adapter-managed mapping rather than silently changing the public hostname convention.

### Isolation and lifecycle

- Production deploys only from the protected production branch/release process to the application's stable Worker.
- Each open pull request receives its own Preview identity and URL. New commits to that pull request update its Preview without changing Production or another PR's Preview.
- Preview bindings, environment variables, and secrets are distinct from Production. Preview uses test resources and synthetic/non-sensitive data.
- Preview deployments must not receive Production credentials or write access to Production resources.
- The PR workflow reports the stable Preview URL and the specific deployment/commit identity for review.
- Closing a pull request or deleting its source branch must trigger Preview cleanup, or a documented reconciliation process must remove stale previews. Cleanup behaviour must be verified against the selected Cloudflare Preview mechanism; do not assume branch closure automatically deletes every associated resource.
- Production rollback targets a previously recorded immutable artifact. Preview cleanup must not affect the Production Worker.

Cloudflare documents branch Previews as isolated environments with their own variables, secrets, bindings, and observability. It also distinguishes a stable Preview URL (latest deployment for that branch) from a deployment URL (one specific deployment). The platform should retain the stable PR alias for review and record the immutable deployment URL or artifact identity for auditability.

### Project-owned intent and centrally managed authority

An application package declares whether it opts into Production and PR Preview deployment, its stable Worker identity, and any non-secret environment/resource requirements. The shared deployment tooling interprets that intent.

The application manifest does not own credentials, account identifiers that grant authority, or production approval. Trusted CI configuration and the deployment control plane own provider credentials, resource provisioning, access policies, approval gates, and cleanup authorization.

This topology intentionally replaces the current single workspace Worker deployment as the long-term default for independent applications. A workspace-level integration deployment may remain as an optional test surface, but it is not the Production owner of every application.

### Operational note

Cloudflare describes `workers.dev` as suitable for getting started and personal/hobby projects, and recommends a custom domain or Workers route for business-critical Production services. The hostname convention above is the selected initial topology for this platform; before treating it as a business-critical public production endpoint, review whether the application should move to a custom domain. The application/Worker ownership model remains the same either way.
