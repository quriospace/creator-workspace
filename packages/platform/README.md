# Creator Workspace Platform

The platform package is an application lifecycle orchestrator and deployment tool. It is not an application runtime and does not compile application source itself. Each application hook executes in a Node worker thread with a sanitized environment; Cloudflare credentials remain in the platform process. Hook return values must be structured-cloneable. This is environment separation, not a security sandbox: application packages are trusted repository code.

## Public API

- `runApplicationLifecycle`: discovers an application's lifecycle entry point and invokes hooks in fixed order.
- `logger`: structured lifecycle logging.
- `resolveWithin`: safe application-root path resolution.
- `inspectArtifact`: validates a portable artifact and rejects unsafe filesystem entries.
- `createCloudflareProvider`: executes a Cloudflare Worker deployment from application-owned Wrangler configuration.

TypeScript contracts are exported from `index.d.ts`.

## Lifecycle

Applications declare `creatorPlatform.lifecycle` in `package.json` and export functions from one entry point. `build(context)` is required. Optional hooks are `validate`, `prepare`, `packageArtifact`, `deployPrepare`, and `verify`.

The platform owns this order:

`validate → prepare → build → packageArtifact → deployPrepare → provider deployment → verify`

A build-only invocation stops after packaging. Deployment credentials are not included in lifecycle hook context.

## CLI

From the repository root, after installing this package and the application dependencies:

```sh
node packages/platform/bin/platform.mjs build --app projects/idea-garden
node packages/platform/bin/platform.mjs deploy --app projects/idea-garden
```

The CLI and lifecycle engine have no GitHub Actions dependency. GitHub Actions supplies the source revision and environment context, then invokes the same CLI.

Cloudflare is the first provider. The application owns its `wrangler.jsonc`; the platform owns the Wrangler invocation and credentials.
