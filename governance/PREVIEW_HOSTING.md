# Cloudflare Workers hosting and previews

## Standard deployment

Use GitHub Actions as the only build/deploy controller. Each template-derived workspace has its own Worker identity for production and isolated branch Previews. The template repository and each generated workspace deploy independently.

- Production: successful workspace validation for a push to main triggers the Production workflow. It creates immutable tags for reviewed release requests, builds published assets without Cloudflare credentials, then deploys them through the protected Production GitHub Environment. A separate smoke test runs only after deployment succeeds.
- Preview: an authorized repository owner or collaborator comments exactly /preview on an open PR targeting this repository. This works for PRs from both forks and branches in the canonical repository.
- The Preview workflow resolves the PR's current head SHA and GitHub's prospective merge commit SHA. It builds that merge commit, so the preview includes the current base branch plus the proposed PR changes.
- Preview deployment is manual through /preview; it is not triggered automatically by pushes or every PR update. A contributor can make many commits and request a new preview whenever they want a reviewable checkpoint.
- When a PR closes, the workflow deletes its PR-specific Preview.
- Do not enable Cloudflare Workers Builds automatic production builds or automatic branch previews; GitHub Actions remains the single deployment controller.
- Do not add workflow_dispatch or a second manual Preview trigger. /preview is the single Preview creation command.
- WORKER_PRODUCTION_URL is an optional repository variable used only by the post-deployment production smoke-test job.

## Preview authorization and trust boundaries

- The /preview command is accepted only when the commenter association is OWNER or COLLABORATOR. Organization membership alone is not sufficient.
- The PR must be open and target the canonical repository. Fork PRs are supported.
- The build checks out the exact prospective merge commit and executes PR-controlled build code in a job with read-only repository permissions. It receives only the three public Development backend build variables (`DEVELOPMENT_VITE_SUPABASE_URL`, `DEVELOPMENT_VITE_SUPABASE_PUBLISHABLE_KEY`, and `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY`), mapped to their Vite names. It receives no production backend variables, Cloudflare token or creator-profile variables. These Development values are public client configuration, not secrets; never store a service-role key or Turnstile secret in them.
- The deployment job checks out the canonical repository's trusted default branch. It downloads the already-built static artifact; it does not check out, install dependencies from, or execute scripts from the PR.
- Wrangler is installed into an isolated temporary directory with lifecycle scripts disabled. The Cloudflare token is injected only into the final Preview deployment step.
- The deployment command uses the Worker name from trusted `wrangler.jsonc` and supplies only the PR-specific Preview name (`pr-<number>`). This produces URLs such as `pr-4-creator-workspace-kit.<subdomain>.workers.dev`. There is no separate Preview Worker identity or `CLOUDFLARE_PREVIEW_WORKER_NAME` variable.
- Pass `--ignore-base-config` so dashboard Preview Base settings cannot silently add bindings or secrets. Keep the trusted Wrangler `previews` configuration empty until isolated Preview-only resources are deliberately designed. The app's browser-side backend points only to the dedicated Development Supabase project; never attach production databases, buckets, KV namespaces, service bindings, secrets, or authentication sessions to Preview.
- Preview artifact validation runs again in the trusted deployment job. It rejects creator-owned preference files, unexpected portfolio fields, unselected projects, symlinks, environment files, credentials/key files, and Worker runtime files such as _worker.js and _routes.json.
- A Preview URL is public unless Cloudflare Access is configured. Treat PR project content as public and do not put private details, credentials, or secrets in a PR merely because it is a fork.

## Portfolio and creator profile behavior

- Preview generates its own portfolio manifest from every project registered in `projects/index.json`. It builds each app from the exact prospective PR merge commit, so unreleased demo apps and in-progress projects can be explored without changing the public release selection.
- Production remains deliberately different: it uses `portfolio/portfolio.json` and immutable release tags. A project can therefore appear in a PR Preview without being included in the production portfolio.
- Preview always generates creator/profile.json from the canonical synthetic defaults in creator/profile.defaults.json. Preview mode deliberately ignores all CREATOR_* environment variables.
- Production generates the same structured creator/profile.json from these optional GitHub Actions repository variables:
  - PRODUCTION_CREATOR_DISPLAY_NAME
  - PRODUCTION_CREATOR_TAGLINE
  - PRODUCTION_CREATOR_BIO
  - PRODUCTION_CREATOR_LOCATION
- These creator-profile values are embedded in the public portfolio JSON. They are not secrets. Only put information here that is intended to be public. If a variable is unset or empty, the generator uses the corresponding value from creator/profile.defaults.json. This file is the single source of truth for profile defaults; generated creator/profile.json is a build artifact, not an editable source file.
- The profile is rendered using textContent, not HTML insertion. The creator profile is generated at build time; no private profile file is copied from the workspace into Preview.

## Required repository configuration

- CLOUDFLARE_ACCOUNT_ID: repository variable.
- CLOUDFLARE_API_TOKEN: repository secret. It is used only by the trusted deployment and cleanup steps.
- `DEVELOPMENT_VITE_SUPABASE_URL`, `DEVELOPMENT_VITE_SUPABASE_PUBLISHABLE_KEY`, and `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY`: repository variables used only by PR Preview builds. They must point to the dedicated Development Supabase project. The Supabase Auth CAPTCHA secret is configured in Supabase, not GitHub or the Vite build.
- `PRODUCTION_VITE_SUPABASE_URL`, `PRODUCTION_VITE_SUPABASE_PUBLISHABLE_KEY`, and `PRODUCTION_VITE_TURNSTILE_SITE_KEY`: repository variables used only by production builds.
- Optional production profile variables: the four PRODUCTION_CREATOR_* values listed above.
- Optional WORKER_PRODUCTION_URL: repository variable for production smoke testing; it must point to this repository's own production Worker URL.
- The Cloudflare token should have only the permissions needed to manage Workers. Worker Previews isolate branch code and Preview configuration under the same Worker, but any external account-level resources must still be deliberately isolated.

## Browser smoke-test boundaries

- Pull-request validation runs local Playwright tests against a locally built site. It does not contact the production Worker.
- After a Preview deployment succeeds, a credential-free Playwright job tests the deployed Preview URL, verifies the synthetic creator profile, and reads the generated Preview project manifest and a registered project page.
- The Preview smoke-test job has no Cloudflare token, no private creator data and read-only repository permissions. The built app contains public Development Supabase client settings and the public Turnstile sitekey, never a service-role key or Turnstile secret.
- Production browser smoke tests run only after the Production deploy job succeeds and only when WORKER_PRODUCTION_URL is configured. They validate the deployed production profile and portfolio without assuming synthetic creator details.
- A successful deployment URL is posted to the PR only after the Preview smoke test passes and the PR head and prospective merge commit are still current.

## Migration from Workers Builds

Before enabling GitHub Actions deployments, disable automatic production builds and branch previews in Cloudflare Workers Builds, remove old Workers Builds environment variables, and keep the existing production Worker and workers.dev hostname. Do not delete the production Worker. A trusted adult should review Cloudflare permissions, secrets and production deployment settings.
