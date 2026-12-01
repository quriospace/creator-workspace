# Cloudflare Workers hosting and previews

## Standard deployment

Use one Cloudflare Worker with Static Assets for the portfolio and published project releases. GitHub is the source of truth and GitHub Actions is the only build/deploy controller.

- Production: successful workspace validation for a push to `main` triggers the Production workflow. It creates tags for reviewed release requests, builds published assets in a credential-free job, then deploys the artifact using Wrangler. A separate smoke-test job runs only after a successful production deployment.
- Preview: add a PR comment containing exactly `/preview`. The issue-comment workflow resolves the open PR's head commit, builds its assets without deployment credentials, then deploys the artifact using trusted default-branch Wrangler configuration and repository-level deployment configuration.
- The Preview command is accepted only on open PRs from branches in this repository and from an owner, member or collaborator.
- Do not enable Cloudflare Workers Builds automatic production builds or branch previews; that would create a second deployment controller.
- Do not use `workflow_dispatch`, a second manual trigger, or automatic Preview deployment on pushes. The PR comment is the single Preview trigger.
- `WORKER_PRODUCTION_URL` is an optional repository variable used only by the post-deployment production smoke-test job, never by pull-request validation.

## Preview behavior

Each Preview is an isolated branch environment under the same Worker, with its own URL. Repeating `/preview` updates that branch Preview to the latest PR head commit. The build includes branch project folders and the reusable portfolio shell.

The Preview build generates a synthetic sample portfolio manifest. It does not copy `portfolio/portfolio.json` from the PR, so creator-owned published project selections are not exposed through the Preview homepage. The sample project is a fixture for layout review, not a release.

The PR-controlled build job has no Cloudflare token. The credentialed deployment job checks out Wrangler configuration from the default branch and receives only the built static artifact. This prevents PR-controlled dependency or build scripts from accessing deployment credentials.

Preview URLs are public unless Cloudflare Access is configured; use synthetic data only. The workflow reports the exact PR commit and URL in a PR comment. Fork PRs are excluded because deployment requires credentials. The same-repository guard in the workflow must remain in place.

## Browser smoke-test boundaries

- Pull-request validation runs local Playwright tests against a locally built site. It does not contact the production Worker.
- The Preview workflow deploys the artifact first, then runs a browser smoke test against the returned Preview URL.
- The Preview and production smoke tests intercept the portfolio JSON request with a synthetic fixture. They do not read or modify creator-owned portfolio data.
- Production browser smoke tests run only after the Production deploy job succeeds and only when `WORKER_PRODUCTION_URL` is configured.
- The smoke-test jobs have no Cloudflare token and do not perform deployments.

## Configuration

- Both deployment workflows use the repository secret `CLOUDFLARE_API_TOKEN` and repository variable `CLOUDFLARE_ACCOUNT_ID`. The token is injected only into the actual Wrangler deployment step, never into build jobs, dependency installation or smoke-test jobs.
- Production builds read `PRODUCTION_VITE_SUPABASE_URL`, `PRODUCTION_VITE_SUPABASE_PUBLISHABLE_KEY` and optional `PRODUCTION_VITE_TURNSTILE_SITE_KEY` from repository-level Actions variables. Preview builds read `DEVELOPMENT_VITE_SUPABASE_URL`, `DEVELOPMENT_VITE_SUPABASE_PUBLISHABLE_KEY` and optional `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY` from repository-level Actions variables. The workflows map these values to the ordinary `VITE_*` names expected by Vite.
- Both Production and Preview build jobs have no Cloudflare credentials and do not attach a GitHub Environment. Each separate deployment job installs Wrangler before the token is exposed and provides `CLOUDFLARE_API_TOKEN` only to its deployment step. The Production deploy job alone attaches the `Production` Environment for its protection rules and approvals; it does not obtain its Cloudflare token or account ID from that Environment.
- The project build script injects `VITE_SUPABASE_APP_ID` from project metadata. Never configure a global app ID. Vite variables are embedded in browser assets at build time, not Worker runtime variables. Never put service-role keys, database passwords or Turnstile secret keys in browser variables.

## Migration from Workers Builds

Before enabling GitHub Actions deployments, disable automatic production builds and branch previews in Cloudflare Workers Builds, remove old Workers Builds environment variables, and keep the existing Worker and `workers.dev` hostname. Do not delete the Worker. A trusted adult should review cloud permissions, secrets and production deployment settings.
