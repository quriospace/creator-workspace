# Cloudflare Workers hosting and previews

## Standard deployment

Use GitHub Actions as the only build/deploy controller. Production and Preview use separate Worker targets.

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
- The build checks out the exact prospective merge commit and executes PR-controlled build code in a credential-free job. It has read-only repository permissions and receives no Cloudflare token, production variables, development backend variables, or creator-profile variables.
- The deployment job checks out the canonical repository's trusted default branch. It downloads the already-built static artifact; it does not check out, install dependencies from, or execute scripts from the PR.
- Wrangler is installed into an isolated temporary directory with lifecycle scripts disabled. The Cloudflare token is injected only into the final Preview deployment step.
- The deployment command uses the trusted CLOUDFLARE_PREVIEW_WORKER_NAME, which must differ from the production Worker name in wrangler.jsonc. The --ignore-base-config flag prevents dashboard Preview Base settings from silently adding bindings or secrets.
- Keep the trusted Wrangler previews configuration empty unless Preview-only resources have been deliberately designed. Never attach production databases, buckets, KV namespaces, service bindings, secrets, or authentication sessions to Preview.
- Preview artifact validation runs again in the trusted deployment job. It rejects creator-owned preference files, unexpected portfolio fields, unselected projects, symlinks, environment files, credentials/key files, and Worker runtime files such as _worker.js and _routes.json.
- A Preview URL is public unless Cloudflare Access is configured. Treat PR project content as public and do not put private details, credentials, or secrets in a PR merely because it is a fork.

## Portfolio and creator profile behavior

- Preview uses the PR's actual portfolio/portfolio.json; it does not replace the PR's portfolio with a generic sample. Only projects selected by that manifest are included in the deployed artifact.
- If a selected project already has an immutable release tag, Preview builds that tagged version, matching the production release selection. If the PR adds a new publish:true release request whose tag does not exist yet, Preview builds that project's files from the prospective merge commit; the production workflow creates the immutable tag after the reviewed merge.
- Preview always generates creator/profile.json from fixed synthetic defaults (Your name, generic tagline and bio, blank location). Preview mode deliberately ignores all CREATOR_* environment variables.
- Production generates the same structured creator/profile.json from these optional GitHub Actions repository variables:
  - PRODUCTION_CREATOR_DISPLAY_NAME
  - PRODUCTION_CREATOR_TAGLINE
  - PRODUCTION_CREATOR_BIO
  - PRODUCTION_CREATOR_LOCATION
- These creator-profile values are embedded in the public portfolio JSON. They are not secrets. Only put information here that is intended to be public. If a variable is unset or empty, the generator uses the safe default.
- The profile is rendered using textContent, not HTML insertion. The creator profile is generated at build time; no private profile file is copied from the workspace into Preview.

## Required repository configuration

- CLOUDFLARE_ACCOUNT_ID: repository variable.
- CLOUDFLARE_API_TOKEN: repository secret. It is used only by the trusted deployment and cleanup steps.
- CLOUDFLARE_PREVIEW_WORKER_NAME: repository variable naming a dedicated Preview Worker, distinct from the production Worker. For this kit repository, a suitable value is creator-workspace-kit-preview. For a CurioSpace consumer repository whose production Worker is curiospace, use a distinct value such as curiospace-preview.
- Optional production profile variables: the four PRODUCTION_CREATOR_* values listed above.
- Optional WORKER_PRODUCTION_URL: repository variable for production smoke testing.
- The Cloudflare token should have only the permissions needed to manage Workers. A separate Cloudflare account for Preview provides a stronger account-level boundary than using a separate Worker name in the same account.

## Browser smoke-test boundaries

- Pull-request validation runs local Playwright tests against a locally built site. It does not contact the production Worker.
- After a Preview deployment succeeds, a credential-free Playwright job tests the deployed Preview URL, verifies the synthetic creator profile, and reads the actual deployed PR portfolio manifest and selected project page.
- The Preview smoke-test job has no Cloudflare token, no private creator data and read-only repository permissions.
- Production browser smoke tests run only after the Production deploy job succeeds and only when WORKER_PRODUCTION_URL is configured. They validate the deployed production profile and portfolio without assuming synthetic creator details.
- A successful deployment URL is posted to the PR only after the Preview smoke test passes and the PR head and prospective merge commit are still current.

## Migration from Workers Builds

Before enabling GitHub Actions deployments, disable automatic production builds and branch previews in Cloudflare Workers Builds, remove old Workers Builds environment variables, and keep the existing production Worker and workers.dev hostname. Do not delete the production Worker. A trusted adult should review Cloudflare permissions, secrets and production deployment settings.
