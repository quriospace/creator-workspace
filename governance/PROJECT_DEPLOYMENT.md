# Project deployment

## Ownership and boundary

Each project owns `deploy:preview` and `deploy:production` commands. They delegate to the private local `@creator-workspace/platform` package under `packages/platform`. The package owns shared deployment mechanics and Worker runtime bundling; the project owns its source, build, manifest, and deployment intent.

The package is intentionally unpublished. Project builds remain independently runnable, but deployment commands currently require this workspace checkout. Do not add a registry dependency on the private package until its distribution and provenance policy is approved.

## One project per run

Every project deployment selects exactly one project ID. Preview selects a registered project from the PR source. Production selects a project already included in the immutable release portfolio. The selected project's pinned capability dependency closure is the only capability set built for that deployment.

## Commands and API

From a project directory:

- `npm run deploy:preview`
- `npm run deploy:production`

The public APIs are separate:

- `@creator-workspace/platform/deployment/preview`
- `@creator-workspace/platform/deployment/production`

Do not introduce a public generic environment switch. Shared code belongs in private package internals. The package CLI expects to run from a project directory inside this repository.

## Preview

Preview uses current PR project source and Development-only Turnstile values. Required environment: `PR_NUMBER`, `PREVIEW_HEAD_SHA`, `CLOUDFLARE_API_TOKEN`, `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, and `TURNSTILE_SESSION_SECRET`. The Preview deployment is PR-scoped and must be removed when its PR closes.

PR-controlled source must never receive deployment credentials. A trusted workflow must build untrusted source without credentials, validate the resulting artifact against trusted configuration, and only then perform credentialed deployment.

## Production

Production uses the project's immutable release tag and requires the project to be selected in `releases/portfolio.json`. Run only through a protected GitHub Production environment from `main`, with explicit confirmation and Production-only credentials. The package validates the main-branch and confirmation context; GitHub environment protection remains the actual approval boundary.

## Workspace integration

The deployment workflows build and deploy exactly one selected project per run. There is no workspace-wide project Worker deployment path. The general workspace application build remains a separate local/CI validation concern, not a deployment target.
