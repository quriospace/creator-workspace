# Creator Workspace package architecture

## Goal

The package-based application system is the target architecture for Creator Workspace. It is being developed alongside the legacy project/runtime pipeline so the new model can mature independently. The long-term direction is to make this system the kit's only application model and deprecate the legacy project and capability pipeline after migration and parity are demonstrated.

This document defines the new system's contracts and boundaries. It does not require new applications to adopt the legacy `projects/`, `capabilities/`, catalogue, or shared-Worker conventions.

## Core responsibilities

- **Application packages** own product code, dependencies, build commands, application lifecycle hooks, and the artifact they produce.
- **The platform package** validates the application contract, resolves declared capabilities and the deployment provider, installs deployment-provider dependencies, orchestrates lifecycle stages, inspects artifacts, and invokes deployment and verification.
- **Deployment provider packages** implement infrastructure-specific deployment. Cloudflare and Wrangler are isolated in `@creator-workspace/provider-cloudflare-deployment`.
- **Host-service provider packages** implement narrow external-service contracts used at application runtime. They are providers, but they do not implement the deployment-provider contract.
- **Capability packages** expose versioned application services through a stable capability contract. They declare the host services they require and the application services they provide.
- **The runtime package** composes the capabilities selected by the application, exposes their services to application request handlers, and provides reusable request-time security enforcement.
- **GitHub Actions** authorizes the PR command, selects and checks out the exact source revision, installs the application and platform packages, runs CI checks, supplies narrowly scoped deployment credentials, invokes the platform, and records the result. It does not parse application manifests, resolve deployment providers, install their dependencies, or decide deployment behavior.

## Package layout

The new package system groups packages by role while keeping each leaf directory an independently installable package:

```text
packages/
  apps/
    idea-garden/       # @creator-workspace/app-idea-garden
  providers/
    cloudflare-deployment/ # @creator-workspace/provider-cloudflare-deployment
    cloudflare-turnstile/ # @creator-workspace/provider-cloudflare-turnstile (host-service provider)
    supabase-identity/   # @creator-workspace/provider-supabase-identity (identity provider)
    supabase-data/       # @creator-workspace/provider-supabase-data (data provider)
  capabilities/
    idea-tags/         # @creator-workspace/capability-idea-tags
    turnstile/         # @creator-workspace/capability-turnstile
    data/              # @creator-workspace/capability-data
  platform/            # @creator-workspace/platform (lifecycle control plane)
  runtime/             # @creator-workspace/runtime (request execution)
```

Directory names express the package category; package names carry the role prefix. Do not repeat the category in the directory leaf.

## Platform, providers and runtime boundaries

- **Platform** is the lifecycle control plane. It reads and validates the application manifest, resolves and validates declared packages, runs application lifecycle stages, inspects artifacts, selects and loads the declared deployment provider, prepares its dependencies, and invokes deployment and verification.
- **Deployment providers** implement deployment operations only. The Cloudflare deployment provider is not a general-purpose home for Cloudflare APIs used by application requests.
- **Host-service providers** implement narrow external-service adapters. The Cloudflare Turnstile provider owns the Siteverify URL, outbound request, secret binding closure, timeout, response allowlist, and provider-error normalization. It exposes the abstract host service name `turnstile.siteverify`.
- **Runtime** is the application execution layer. It composes the capabilities selected by the application and exposes their services to application request handlers. It also owns reusable HTTP/session mechanics that must be consistent across applications; it does not own app-specific route handlers, content, or deployment.
- The platform validates capability package metadata before deployment. At Worker startup, the runtime composes the same application manifest declarations with statically imported package entry points. It owns capability factory invocation, dependency injection, and service registration.
- The runtime's Turnstile gate is optional but shared: applications enable it through the capability declaration and delegate requests to `createTurnstileGate`. It serves the challenge page, verifies the token through `turnstile.verify`, issues a signed short-lived HttpOnly cookie, and enforces that cookie on protected page and API requests. Application Workers do not reimplement this protocol.
- Each capability factory receives only host service names listed in its `requires` metadata. Missing required services fail startup. The runtime does not pass the entire host registry to every capability.

Deployment remains a **provider** contract, not an application capability. Capabilities expose services that application code consumes; providers adapt external identity or infrastructure implementations to stable contracts. Host-service providers implement runtime host-service contracts; identity providers implement the identity auth contract; deployment providers implement the deployment contract.

## Package terminology and public imports

- A **capability** is a composable application feature that an application declares and the runtime composes.
- A **service** is a named interface or operation that another part of the system can call. A capability can require host services and provide application services; a service is not itself necessarily a capability.
- A **provider** is an implementation that supplies a service or platform operation. Deployment providers and host-service providers are both providers, with different contracts and consumers.
- The **platform** owns build/deployment lifecycle orchestration. The **runtime** owns request-time capability composition and shared request mechanics.

Every package exposes its supported JavaScript API from its package root. Consumers import from `@creator-workspace/<package>`; they do not import implementation subpaths. Each package's `src/index.mjs` is a small public re-export barrel. Implementation belongs in cohesive modules named for their responsibility. Split substantial functions or cohesive areas into separate files, but keep small related functions together and allow a module to export multiple related functions. Internal modules import one another with relative paths; they do not import through their own package root. `./package.json` may remain an explicit metadata export where consumers need package metadata.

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
      "provider": "@creator-workspace/provider-cloudflare-deployment",
      "config": {
        "configFile": "./wrangler.jsonc",
        "runtimeBindings": {
          "variables": ["TURNSTILE_SITE_KEY"],
          "secrets": ["TURNSTILE_SECRET_KEY", "TURNSTILE_SESSION_SECRET"]
        }
      }
    },
    "capabilities": {
      "idea-tags": {
        "package": "@creator-workspace/capability-idea-tags",
        "version": "^1.0.0"
      },
      "turnstile": {
        "package": "@creator-workspace/capability-turnstile",
        "version": "^1.0.0",
        "config": { "enabled": true }
      }
    }
  }
}
```

The platform validates the contract version, application identifier, lifecycle path, artifact declaration, deployment provider package, and capability declarations. Provider-specific configuration is opaque to the platform and interpreted only by the selected provider adapter. Capability config is passed to its capability factory; the runtime gate's enablement is read by the application Worker from the same manifest declaration.

An application build remains independently invocable with its own package build command. It does not need the platform package installed or running. The platform's build lifecycle invokes that app-owned command and validates the declared output.

## Lifecycle

The platform controls this order:

`validate → prepare → build → packageArtifact → inspect artifact`

Database migrations are a separate, explicit operator command (`creator-platform migrate`). They are never part of build, deploy, preview deployment, or Worker startup. The command selects an application and an explicit environment, loads that application's declared data provider, and applies only its pending SQL migrations.

Deployment continues with:

`resolve provider → prepare provider dependencies → deploy → verify`

Application hooks receive application metadata, safe `APP_CONFIG_*` configuration, artifact paths, resolved capability metadata, and prior lifecycle results. They do not receive deployment credentials, GitHub credentials, process access to platform utilities, or provider-specific bindings. The context is a stable data contract, not a sandbox for untrusted package code; application and capability packages are trusted repository code.

The platform owns mandatory artifact inspection, including path containment, symbolic-link rejection, prohibited secret/config paths, and the declared artifact entry. Artifact entry paths are application-declared rather than hard-coded to HTML.

## Preview deployment

A repository collaborator can request a preview for an application package on an open pull request with:

```text
/deploy-app-preview packages/apps/<application-directory>
```

The workflow authorizes the commenter, checks out the exact pull-request head, installs the selected application's dependencies and the platform package, runs platform and application tests, passes narrowly scoped deployment credentials, and invokes one platform deployment command. It grants `issues: write` and `pull-requests: write` so the Actions token can publish the per-run result comment on the PR. The platform validates the app contract, resolves and validates its declared provider, installs that provider package's dependencies, runs the application lifecycle, deploys, verifies, and writes a structured result file. The workflow reads that result only to publish the URL as an Actions output.

Every workflow run, including retries, posts a new PR conversation comment with its own workflow run link, selected application, source commit, test outcomes, deployment outcome, and preview URL when available. The original command and all earlier results remain unchanged. GitHub issue comments do not support nested replies, so each result appears as a separate comment in the PR conversation.

## Deployment provider contract

A deployment provider is an independently installed package named by the application manifest. Its package manifest declares `creatorWorkspaceProvider.contractVersion = 1`. It exports `createDeploymentProvider({ applicationDirectory })`, returning an adapter with `deploy(input)`. The platform loads the declared package from the application's dependency graph, checks its contract version, installs its declared dependencies when needed, and passes it opaque provider configuration and the deployment environment.

The platform transports `deployment.config` unchanged; it does not interpret provider-specific keys. The selected provider validates and interprets that configuration. The Cloudflare provider's optional `runtimeBindings.variables` and `runtimeBindings.secrets` arrays name environment variables that must be installed on the deployed Worker. Public variables are passed to Wrangler during deployment; secrets are installed with Wrangler's secret command using stdin, never as command-line values. Missing declared values fail before deployment. Cloudflare-specific bindings such as Worker Service Bindings are declared in the application's Wrangler config and are passed through unchanged by the provider; they are not application runtime variables or capability services. The Preview workflow supplies the Development Turnstile site key and secrets to this provider contract. The core platform has no dependency on Wrangler, Cloudflare environment names, or Cloudflare config formats. The Cloudflare deployment provider package owns those details and its Wrangler dependency. A second provider can implement the same adapter contract without modifying application lifecycle code or platform core.

## Capability contract and runtime composition

A capability package declares `creatorWorkspaceCapability` metadata in its own package manifest: `contractVersion`, stable `id`, runtime `entry`, required host service names in `requires`, and provided application service names in `provides`.

The application declares the capability package and a compatible version in `creatorWorkspace.capabilities`. The platform resolves the installed package, validates its identifier, contract version, declared version, entry point, and service metadata. The package root export must point directly to the same module as `creatorWorkspaceCapability.entry`; v1 intentionally uses a simple string root export rather than conditional export maps. Missing or incompatible packages fail before deployment. Runtime repeats installed-version and root-entry checks against the application manifest before composing statically imported modules.

The runtime receives the application manifest and a statically imported package registry (required by the Worker bundler). It derives each capability's ID and configuration from the manifest, verifies package metadata, invokes the factories, and registers their services. Adding a capability requires its package dependency and one static module import/registry entry for bundling; it does not require hand-maintaining a second capability registration/configuration list or changing platform core.

Each capability factory receives only the host service names listed in its `requires` metadata. Missing required services fail startup. The runtime does not pass the entire host registry to every capability. The top-level injected registry is frozen; this is dependency-surface isolation for trusted package code, not a security sandbox against malicious code.

The runtime rejects missing or extra package registrations, mismatched capability IDs, duplicate capability IDs, duplicate service names, and runtime service sets that differ from declared `provides` metadata. Applications call services through stable names exposed by the runtime.

The data capability exposes a narrow allowlisted data contract; its provider implements Supabase Data API operations and a separate PostgreSQL migration entry point. Application manifests declare the provider, schema and migration directory, while the capability config explicitly allowlists tables. Data migrations are operator-triggered only and are not coupled to deployment lifecycle.

Capabilities must not receive unrestricted environment access. The Cloudflare Turnstile provider's Siteverify adapter is injected as the abstract host service `turnstile.siteverify`; the Turnstile capability receives only that function, never the secret or unrestricted `fetch`. Do not add speculative generic service frameworks before a second concrete use case requires them.

Identity, data, and AI capabilities must define configuration schemas, secret requirements, permissions, lifecycle needs, and data ownership. In particular:
- Anonymous identity and registered accounts should be one identity model with a guest-to-account upgrade path.
- Data persistence must enforce user/application authorization server-side; a client-side identity is not an authorization boundary. The initial Supabase data provider uses a server-only service-role credential because consumer apps receive trusted Identity Hub user metadata rather than a Supabase JWT. Service-role requests bypass RLS, so every provider operation applies the trusted user ID as a mandatory owner scope and SQL adds composite ownership constraints. RLS policies are defense in depth for non-service-role access, not protection for service-role calls. See [Application-owned data](DATA.md).
- Turnstile verification must happen server-side and remains separate from authentication.
- AI providers must be replaceable behind a stable service interface, with server-side credentials and usage controls.

## Turnstile request protection

The package-based application default is to enable Turnstile when the capability is declared; an explicit `config.enabled: false` is the opt-out. The public site key is supplied at Worker runtime as `TURNSTILE_SITE_KEY`, the Cloudflare Siteverify secret as the Worker secret `TURNSTILE_SECRET_KEY`, and a separate random signing secret (at least 32 characters) as `TURNSTILE_SESSION_SECRET`. No secret is stored in the manifest, build variables, or browser assets.

The browser does not call a bare verification endpoint and then proceed on trust. The shared runtime owns the complete flow:

1. Unauthenticated page requests redirect to `/_platform/turnstile/challenge`; API requests fail with 403 until a session exists.
2. The shared challenge page renders the Cloudflare widget with the fixed `project_access` action.
3. The challenge callback posts only the token to `/_platform/turnstile/verify`. The runtime derives the expected action and hostname itself, enforces same-origin JSON requests and a bounded body, and invokes `turnstile.verify`.
4. Only a successful verification issues a signed, 12-hour, HttpOnly, Secure, SameSite=Lax, host-only cookie. The cookie is bound to the application ID and hostname.
5. The runtime checks the signature, expiry, application ID, and hostname on every protected request. The browser cannot turn an unverified response into an accepted API request.

The challenge and verification routes are shared runtime routes, not application routes. The application Worker only delegates to the gate and continues to own its actual API handlers. `/health` remains available without a challenge for deployment verification. Missing site key or signing secret fails closed with 503.

This is an anti-abuse access gate, not authentication or authorization. The session cookie does not identify a person or grant access to user data. It does not replace endpoint authorization, rate limiting, or abuse/cost controls.

## Reference implementation

Idea Garden demonstrates:
- Independent package build and static artifact.
- A Cloudflare Service Binding from the consumer Worker to the central Identity Hub Worker.
- Application contract v1.
- Cloudflare deployment through the separate deployment provider package.
- Capability declaration and platform-side package validation.
- Manifest-driven runtime composition of the `idea-tags` and `turnstile` capabilities.
- A browser UI action that calls `POST /api/ideas/tags` and displays deterministic suggestions.
- Deployment verification that exercises the capability endpoint and compares the deployed source revision reported by `/health` with the requested source commit.
- A Worker delegating request protection to the shared runtime and invoking application services by stable names.

The reference `idea-tags` capability is deterministic and is deliberately not presented as AI. It proves the package and runtime contract without introducing external credentials or provider coupling. Its page and capability API are protected by the shared runtime gate by default.

## Architectural rules

1. Applications declare required capabilities and configuration in their manifest; runtime composition derives from that declaration.
2. Platform owns lifecycle, validation, artifact inspection, and deployment orchestration; it must not accumulate application-specific capability knowledge.
3. Deployment providers own infrastructure deployment; host-service providers implement narrow runtime adapters.
4. Capabilities declare required host services and provided application services; runtime injects only declared dependencies.
5. Shared request-time security mechanics belong in runtime; application-specific route policy remains in the app.
6. Do not build speculative abstractions, permission frameworks, or generic workflow engines before a concrete second use case requires them.

## Migration direction

The legacy project/capability/runtime system remains present during this experiment and is not a dependency of the package system. New architecture work should not add more coupling to legacy registries, project manifests, generated shared Workers, or portfolio releases.

Migration is a later, explicit programme: inventory existing application capabilities, map them to the new contracts, provide compatibility or migration tooling where justified, move applications incrementally, and only then remove legacy workflows and structures. No legacy deprecation or deletion is performed by this change.
