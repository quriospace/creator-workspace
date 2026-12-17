# Creator Workspace Platform Contract v6

## Core model

The platform manages independent application packages. Each application owns its source, dependencies, build command, application-specific lifecycle behavior, and deployment configuration. Applications may have separate hosts, Workers, and runtime lifecycles.

The platform owns lifecycle orchestration, shared utilities, artifact validation, provider adapters, infrastructure operations, and deployment results. It does not compile application source, compose applications into one runtime, or require applications to import platform code at runtime.

GitHub Actions is an orchestration adapter. It selects the event/source revision, provides execution context and permitted environment values, invokes the platform, and reports the result. Build and deployment implementation belongs in the packages, not in workflow YAML.

## Application package

An application is a standard npm package with a package manifest, dependencies, scripts, source, tests, and a portable build output (normally `dist/`). The package may declare a platform lifecycle entry point through `creatorPlatform.lifecycle` in `package.json`.

Applications expose function-based lifecycle hooks from one entry point. The platform invokes them in a fixed sequence:

`validate → prepare → build → packageArtifact → deployPrepare → provider deployment → verify`

Only `build` is mandatory. A deployment requires `deployPrepare`. Applications own the behavior within their hooks; the platform owns the sequence, context, mandatory checks, and provider operation.

## Platform package

The platform is a standalone package with one public API. Its responsibilities are:

- Discover and validate application lifecycle contracts.
- Construct typed, sanitized execution context and expose reusable utilities.
- Invoke lifecycle hooks in deterministic order and stop on failure.
- Validate portable artifacts and enforce filesystem/security boundaries.
- Execute provider operations and report deployment outcomes.
- Execute application hooks in Node worker threads with a sanitized environment, keeping deployment credentials out of hook context and hook `process.env`. This is environment separation, not a sandbox; application packages are trusted repository code.

The platform is tooling, not a shared application runtime. Its code must not leak into deployed application artifacts.

## Provider boundary

Provider-specific configuration belongs with the application because it describes that application's host, entry point, assets, bindings, and runtime requirements. The platform provider adapter consumes that configuration and performs deployment using platform-held credentials.

Cloudflare Workers is the first provider implementation. Do not build speculative multi-provider abstractions before another real provider is required.

## GitHub integration

GitHub workflows are intentionally thin. They authorize an event, select a source revision, construct environment context, invoke the platform CLI, and report outcomes. They must not contain application build steps, artifact assembly, Wrangler deployment commands, or app-specific lifecycle logic.

Both the application and platform must work outside GitHub Actions. The same platform CLI must be usable locally and from another CI system.

## Release and catalogue policy

Deployment does not require custom project/capability release tags, a central release portfolio, or Preview-to-Production artifact promotion. A production deployment can independently build the selected application from the chosen `main` revision.

Standard package versioning applies to package distribution. Home owns its application catalogue/configuration. Listing an application on Home is an explicit application change and is independent of deployment: a deploy must not silently publish a catalogue entry, and a catalogue entry must not trigger deployment.

## Transition compatibility

The repository still contains the earlier shared-Worker runtime, capability registry, project release tags, portfolio selection, and associated Preview/Production workflows. They remain temporarily for compatibility with existing repository workflows. They are not the target architecture for new platform-managed applications and should be retired in focused follow-up work rather than expanded.
