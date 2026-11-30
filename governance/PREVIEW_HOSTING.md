# Cloudflare Workers hosting and previews

## Standard deployment

Use one Cloudflare Worker with Static Assets for the portfolio and published project releases. GitHub is the source of truth and GitHub Actions is the only build/deploy controller.

- Production: successful workspace validation for a push to `main` triggers the Production workflow. It creates tags for reviewed release requests, builds published assets in a credential-free job, then deploys the artifact using Wrangler.
- Preview: add a PR comment containing exactly `/preview`. The issue-comment workflow resolves the open PR's head commit, builds its assets without deployment credentials, then deploys the artifact using trusted default-branch Wrangler configuration and the Development Environment.
- The Preview command is accepted only on open PRs from branches in this repository and from an owner, member or collaborator.
- Do not enable Cloudflare Workers Builds automatic production builds or branch previews; that would create a second deployment controller.
- Do not use `workflow_dispatch`, a second manual trigger, or automatic Preview deployment on pushes. The PR comment is the single Preview trigger.
- `WORKER_PRODUCTION_URL` is an optional Production environment variable used only by the external CI smoke test.

## Preview behavior

Each Preview is an isolated branch environment under the same Worker, with its own URL. Repeating `/preview` updates that branch Preview to the latest PR head commit. The build includes every project folder present in that branch.

The PR-controlled build job has no Cloudflare token. The credentialed deployment job checks out Wrangler configuration from the default branch and receives only the built static artifact. This prevents PR-controlled dependency or build scripts from accessing deployment credentials.

Preview URLs are public unless Cloudflare Access is configured; use synthetic data only. The workflow reports the exact PR commit and URL in a PR comment. Fork PRs are excluded because deployment requires credentials.

## Configuration

- The Preview workflow uses the `Development` Environment secret `CLOUDFLARE_API_TOKEN` and variable `CLOUDFLARE_ACCOUNT_ID`.
- Production uses the `Production` Environment secret `CLOUDFLARE_API_TOKEN` and variable `CLOUDFLARE_ACCOUNT_ID`.
- Production builds read `PRODUCTION_VITE_SUPABASE_URL`, `PRODUCTION_VITE_SUPABASE_PUBLISHABLE_KEY` and optional `PRODUCTION_VITE_TURNSTILE_SITE_KEY` from repository-level Actions variables. Preview builds read `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and optional `VITE_TURNSTILE_SITE_KEY` from the `Development` Environment. The distinct names prevent Preview builds from falling back to Production configuration.
- The Production build job has no Cloudflare credentials. The separate deployment job installs Wrangler before the token is exposed and provides `CLOUDFLARE_API_TOKEN` only to the deployment step.
- The project build script injects `VITE_SUPABASE_APP_ID` from project metadata. Never configure a global app ID. Vite variables are embedded in browser assets at build time, not Worker runtime variables. Never put service-role keys, database passwords or Turnstile secret keys in browser variables.

## Migration from Workers Builds

Before enabling GitHub Actions deployments, disable automatic production builds and branch previews in Cloudflare Workers Builds, remove old Workers Builds environment variables, and keep the existing Worker and `workers.dev` hostname. Do not delete the Worker. A trusted adult should review cloud permissions, secrets and production deployment settings.
