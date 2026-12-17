# Application lifecycle contract

## Ownership

The platform is an orchestrator and provider adapter, not an application compiler or runtime dependency.

- **Application package:** owns its source, dependencies, package scripts, application-specific validation, preparation, build, artifact checks, deployment preparation, and post-deployment verification.
- **Platform package:** owns lifecycle discovery and ordering, execution context, shared utilities, mandatory artifact/security checks, provider operations, and deployment results.
- **GitHub workflow:** owns event authorization, source revision selection, environment-variable/context assembly, invocation of the platform command, and reporting. It does not implement application build or deployment steps.
- **Provider adapter:** performs infrastructure operations. Cloudflare is the first implementation.

Applications run independently and may have separate hosts, Workers, and runtime lifecycles. The platform does not compose them into a shared Worker or route between applications.

## Application package contract

An application declares its lifecycle entry point in its standard `package.json`:

```json
{
  "name": "@creator-workspace/example-app",
  "version": "1.0.0",
  "scripts": {
    "build": "..."
  },
  "creatorPlatform": {
    "lifecycle": "./platform/lifecycle/index.mjs",
    "artifact": "dist",
    "provider": "cloudflare"
  }
}
```

The lifecycle entry point exposes named functions. Required: `build(context)`. Optional hooks:

1. `validate(context)`
2. `prepare(context)`
3. `packageArtifact(context)`
4. `deployPrepare(context)`
5. `verify(context)`

The platform always invokes supported hooks in this order:

`validate → prepare → build → packageArtifact → deployPrepare → provider deployment → verify`

A build-only operation stops after artifact packaging. A deployment operation requires `deployPrepare` and a configured provider. A failed mandatory stage stops the lifecycle; the platform does not silently continue.

## Context and public utilities

The platform creates the context and supplies application identity, resolved package/artifact paths, a sanitized environment, and the public `context.platform` utility surface.

The public utility surface currently includes structured logging, safe path resolution, and artifact inspection. It is intentionally small. Add APIs only when an actual application needs them.

Context is explicit and immutable at the top level. Each hook executes in a separate Node worker thread whose `process.env` and context contain only the sanitized application environment. GitHub-specific variables, deployment credentials and account identifiers are excluded. Hook return values must be structured-cloneable. Provider credentials are consumed only by the platform provider adapter in the parent platform process. Worker threads provide environment separation, not a sandbox against malicious code or OS-level inspection; application packages are trusted repository code. Applications must not receive provider clients or deployment credentials.

Lifecycle hooks are ordinary exported functions, not subclasses. Applications may organize implementation across files but expose one stable lifecycle entry point. The platform, not the application, controls ordering.

## Artifact and deployment contract

The application owns its build command and emits a portable artifact, conventionally `dist/`. The platform validates that artifact and rejects unsafe paths, symlinks, and environment/credential files before deployment.

The application owns provider-specific deployment configuration such as its Worker name, entry point, asset binding, and required bindings. The platform validates and executes the provider operation; application hooks may prepare configuration and verify the deployed application but cannot perform or authorize deployment themselves.

The deployed application must not include platform lifecycle code. The platform package is a build/deployment tool, not an application runtime dependency.

## GitHub boundary

GitHub provides the event, authorized actor, selected source commit, repository variables/secrets, and a runner. The workflow invokes the platform CLI with the application path and environment context. It must not duplicate application lifecycle logic, artifact assembly, provider commands, or deployment policy.

The platform and application packages must remain usable without GitHub Actions. Local developers must be able to install the package dependencies, run the application build, and invoke the platform CLI directly.

## Current implementation

- Platform package: `packages/platform`.
- Demonstration application package: `projects/idea-garden`.
- Provider: Cloudflare Workers via Wrangler.
- Temporary deployment command: `/deploy-idea-garden` on a merged PR. The workflow runs from the default branch, builds the current `main` revision through the platform lifecycle, deploys the standalone Idea Garden Worker, and performs an HTTP check.
- This first workflow is a simple development deployment path. It is not a Preview/Production promotion system and does not implement a production secrets lifecycle.

The previous shared-Worker, capability-composition, immutable project-release and portfolio deployment architecture remains in the repository for existing workflows during this transition. It is not the contract for new platform-managed application packages and must not be extended as part of this implementation.
