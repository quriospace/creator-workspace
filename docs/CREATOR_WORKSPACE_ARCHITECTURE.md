# Creator Workspace package architecture

## Goal

The package-based application system is the target architecture for Creator Workspace. It is being developed alongside the legacy project/runtime pipeline so the new model can mature independently. The long-term direction is to make this system the kit's only application model and deprecate the legacy project and capability pipeline after migration and parity are demonstrated.

This document defines the new system's contracts and boundaries. It does not require new applications to adopt the legacy `projects/`, `capabilities/`, catalogue, or shared-Worker conventions.

## Core responsibilities

- **Application packages** own product code, dependencies, build commands, application lifecycle hooks, and the artifact they produce.
- **The platform package** validates the application contract, resolves declared capabilities and the deployment provider, installs provider-owned dependencies, orchestrates lifecycle stages, inspects artifacts, and invokes deployment and verification.
- **Deployment provider packages** implement infrastructure-specific deployment. Cloudflare and Wrangler are isolated in `@creator-workspace/provider-cloudflare`.
- **Capability packages** expose versioned application services through a stable capability contract. They do not own application business data or silently acquire access to secrets.
- **The runtime package** composes explicitly selected capability implementations behind service names consumed by application runtime code.
- **GitHub Actions** authorizes the PR command, selects and checks out the exact source revision, installs the application and platform packages, runs CI checks, supplies narrowly scoped deployment credentials, invokes the platform, and records the result. It does not parse application manifests, resolve providers, install provider dependencies, or decide deployment behavior.

## Package layout

The new package system groups packages by role while keeping each leaf directory an independently installable package:

```text
packages/
  apps/
    idea-garden/       # @creator-workspace/app-idea-garden
  providers/
    cloudflare/        # @creator-workspace/provider-cloudflare
  capabilities/
    idea-tags/         # @creator-workspace/capability-idea-tags
  platform/            # @creator-workspace/platform
  runtime/             # @creator-workspace/runtime
```

Directory names express the package category; package names carry the role prefix. Do not repeat the category in the directory leaf (for example, use `capabilities/idea-tags`, not `capabilities/capability-idea-tags`).

## Platform and runtime boundaries

- **Platform** is the lifecycle control plane. It reads and validates the application manifest, resolves and validates declared packages, runs application lifecycle stages, inspects artifacts, selects and loads the declared deployment provider, prepares its dependencies, and invokes deployment and verification.
- **Runtime** is the application execution layer. It composes the capabilities selected by the application and exposes their services to application request handlers. It is not responsible for builds, artifact packaging, or deployment.
- The platform may validate capability declarations before deployment, but runtime composition is the single place that instantiates capability factories and exposes service calls. Do not duplicate composition or package-resolution logic across both layers.

Deployment remains a **provider** contract, not an application capability. Capabilities expose services that application code consumes; providers adapt platform operations to infrastructure. Deploying an application is a platform lifecycle operation, not a feature the application invokes at runtime.

## Application contract v1

An application declares `creatorWorkspace` in its package manifest:

```json
{
  "creatorWorkspace": {
    "contractVersion": 1,
    "id": "idea-garden",
    "lifecycle": "./platform/lifecycle.mjs",
    "artifact": {
      "directory": "dist",
      "entry": "index.html"
    },
    "deployment": {
      "provider": "@creator-workspace/provider-cloudflare",
      "config": {
        "configFile": "./wrangler.jsonc"
      }
    },
    "capabilities": {
      "idea-tags": {
        "package": "@creator-workspace/capability-idea-tags",
        "version": "^1.0.0"
      }
    }
  }
}
```

The platform validates the contract version, application identifier, lifecycle path, artifact declaration, deployment provider package, and capability declarations. Provider-specific configuration is opaque to the platform and interpreted only by the selected provider adapter.

An application build remains independently invocable with its own package build command. It does not need the platform package installed or running. The platform's build lifecycle invokes that app-owned command and validates the declared output.

## Lifecycle

The platform controls this order:

`validate → prepare → build → packageArtifact → inspect artifact`

Deployment continues with:

`resolve provider → prepare provider dependencies → deploy → verify`

Application hooks receive application metadata, safe `APP_CONFIG_*` configuration, artifact paths, resolved capability metadata, prior lifecycle results, and a small set of platform utilities. Provider credentials and GitHub credentials are not passed to application hooks. This is environment separation, not a sandbox for untrusted package code; application and capability packages are trusted repository code.

The platform owns mandatory artifact inspection, including path containment, symbolic-link rejection, prohibited secret/config paths, and the declared artifact entry. Artifact entry paths are application-declared rather than hard-coded to HTML.

## Preview deployment

A repository collaborator can request a preview for an application package on an open pull request with:

```text
/deploy-app-preview packages/apps/<application-directory>
```

The workflow authorizes the commenter, checks out the exact pull-request head, installs the selected application's dependencies and the platform package, runs platform and application tests, passes narrowly scoped deployment credentials, and invokes one platform deployment command. It grants `issues: write` and `pull-requests: write` so the Actions token can publish the per-run result comment on the PR. The platform validates the app contract, resolves and validates its declared provider, installs that provider package's dependencies, runs the application lifecycle, deploys, verifies, and writes a structured result file. The workflow reads that result only to publish the URL as an Actions output.

Every workflow run, including retries, posts a new PR conversation comment with its own workflow run link, selected application, source commit, test outcomes, deployment outcome, and preview URL when available. The original command and all earlier results remain unchanged. GitHub issue comments do not support nested replies, so each result appears as a separate comment in the PR conversation.

## Deployment provider contract

A provider is an independently installed package named by the application manifest. Its package manifest declares `creatorWorkspaceProvider.contractVersion = 1`. It exports `createDeploymentProvider({ applicationDirectory })`, returning an adapter with `deploy(input)`. The platform loads the declared package from the application's dependency graph, checks its contract version, installs its declared dependencies when needed, and passes it opaque provider configuration and the deployment environment.

The core platform has no dependency on Wrangler, Cloudflare environment names, or Cloudflare config formats. The Cloudflare provider package owns those details and its Wrangler dependency. A second provider can implement the same adapter contract without modifying application lifecycle code or platform core.

## Capability contract and runtime composition

A capability package declares `creatorWorkspaceCapability` metadata in its own package manifest:

- `contractVersion`: supported capability contract version.
- `id`: stable capability identifier.
- `entry`: package runtime module.
- `provides`: stable service names implemented by the package.

The application declares the capability package and a compatible version in `creatorWorkspace.capabilities`. The platform resolves the installed package, validates its identifier, contract version, declared version, entry point, and service names. Missing or incompatible packages fail before deployment.

The runtime accepts capability factories and exposes their functions through stable service names. Duplicate capability IDs and duplicate service names fail explicitly. Applications compose only the capabilities they declare and call services through the runtime. This is explicit package composition, not arbitrary remote plugin execution.

**Runtime/manifest consistency is enforced at Worker startup.** The Worker derives the expected capability IDs from its application's `creatorWorkspace.capabilities` manifest and the expected service names from each installed capability package's `creatorWorkspaceCapability.provides` metadata. The runtime rejects a declared capability that is not registered, a registered capability that is not declared, and any runtime service set that differs from the package metadata. This makes manifest/runtime drift a startup failure rather than a deployment-time silent mismatch.

Capability factories receive their declared configuration and a host-supplied `services` registry. This is the provider-neutral infrastructure boundary: a capability defines the interface it needs (for example, a database adapter), while the hosting/runtime bootstrap supplies an implementation. A local development bootstrap and a hosted bootstrap can provide different implementations to the same capability factory. Capabilities must not inspect provider bindings, environment variables, or provider SDKs directly. The runtime freezes the top-level service registry before passing it to factories; each service implementation remains responsible for its own state and safety.

This is an injection contract, not a claim that a database capability or Cloudflare database adapter already exists. Add concrete service interfaces when a real capability requires them, and test the same capability against local and hosted implementations of that interface. Do not add speculative service APIs or a generic provider framework ahead of that use case.

Capabilities must not receive unrestricted environment access. Future identity, data, Turnstile, and AI capabilities must define configuration schemas, secret requirements, permissions, lifecycle needs, and data ownership before implementation. In particular:
- Anonymous identity and registered accounts should be one identity model with a guest-to-account upgrade path.
- Data persistence must enforce user/application authorization server-side; a client-side identity is not an authorization boundary.
- Turnstile verification must happen server-side and remains separate from authentication.
- AI providers must be replaceable behind a stable service interface, with server-side credentials and usage controls.

## Reference implementation

Idea Garden demonstrates:
- Independent package build and static artifact.
- Application contract v1.
- Cloudflare deployment through the separate provider package.
- Capability declaration and platform-side package validation.
- Runtime composition of the `idea-tags` capability.
- A browser UI action that calls `POST /api/ideas/tags` and displays the capability's returned suggestions.
- Deployment verification that exercises the capability endpoint, not just the Worker health route.
- A Worker endpoint invoking the capability by stable service name.

The reference capability provides deterministic tag suggestions. It is deliberately not presented as AI. It proves the package and runtime contract without introducing external credentials or provider coupling.

## Migration direction

The legacy project/capability/runtime system remains present during this experiment and is not a dependency of the package system. New architecture work should not add more coupling to legacy registries, project manifests, generated shared Workers, or portfolio releases.

Migration is a later, explicit programme: inventory existing application capabilities, map them to the new contracts, provide compatibility or migration tooling where justified, move applications incrementally, and only then remove legacy workflows and structures. No legacy deprecation or deletion is performed by this change.
