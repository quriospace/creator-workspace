# Application package workflow

Applications live in package directories in this repository. The current demonstration application remains at `projects/idea-garden`; the platform package lives at `packages/platform`.

An application owns its package manifest, dependencies, source, tests, build command, portable output, lifecycle implementation and provider-specific deployment configuration. It must build from its own directory using only declared npm dependencies. The normal output directory is `dist/`.

## Lifecycle contract

Declare the lifecycle entry point in `package.json`:

```json
{
  "creatorPlatform": {
    "lifecycle": "./platform/lifecycle/index.mjs",
    "artifact": "dist",
    "provider": "cloudflare"
  }
}
```

Export function hooks from that entry point: required `build(context)`; optional `validate`, `prepare`, `packageArtifact`, `deployPrepare` and `verify`. The platform controls the order and supplies context/utilities. See [Application lifecycle contract](APPLICATION_LIFECYCLE.md).

Applications must not import platform runtime internals or rely on GitHub Actions. The platform package is development/deployment tooling and must not be bundled into the application artifact. Application-specific server endpoints belong to the application and its own host/runtime.

## Dependencies and ownership

Use ordinary npm package metadata and dependencies. Do not require custom capability pin/closure resolution or custom release tags to build or deploy a platform-managed application. The application owns its data and domain logic; extract reusable packages only when there is a real consumer beyond the application.

Provider configuration belongs in the application package. For Cloudflare, the application owns its `wrangler.jsonc` Worker name, entry point, static asset binding and runtime bindings. The platform invokes Wrangler using platform-held credentials; those credentials are not passed into application lifecycle hook context.

## Home catalogue

Home owns the configuration/catalogue of applications it lists. Adding or changing an app listing is an explicit Home application change. Deployment does not create or update a catalogue entry, and a catalogue entry does not trigger deployment.

## Current transition

The previous `project.json`, project registry, capability manifests, shared Worker runtime, release requests and portfolio remain for compatibility with existing workspace validation and older workflows. They are not required by the standalone Idea Garden package lifecycle. Do not extend those legacy mechanisms for new application deployments.
