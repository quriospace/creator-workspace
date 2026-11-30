# Cloudflare Workers hosting and previews

## Standard deployment

Use one Cloudflare Worker with Static Assets for the portfolio and published project releases. GitHub is the source of truth and GitHub Actions is the only build/deploy controller.

- Production: pushes to `main` run `npm run build:worker` followed by `npx wrangler deploy`, after successful workspace validation.
- Preview: add a PR comment containing exactly `/preview`. The issue-comment workflow resolves the open PR's head branch and exact commit, runs `npm run build:preview` and `npx wrangler preview`, then posts the Preview URL back to the PR.
- The Preview command is accepted only on open PRs from branches in this repository and from a repository owner, member or collaborator.
- Do not enable Cloudflare Workers Builds automatic production builds or branch previews; that would create a second deployment controller.
- Do not use `workflow_dispatch`, a second manual trigger, or automatic Preview deployment on pushes. The PR comment is the single Preview trigger.
- `WORKER_PRODUCTION_URL` is an optional Production environment variable used only by the external CI smoke test.

## Preview behavior

Each Preview is an isolated branch environment under the same Worker, with its own URL. The workflow gives the Preview a stable name derived from the PR number and branch. Repeating `/preview` updates that branch's Preview to the latest PR head commit. The build includes every project folder present in that branch, not only the project changed by the task.

Avoid automatic Preview deployments on every push. Build a Preview only when a branch is ready for human review. Preview URLs are public unless Cloudflare Access is configured; use synthetic data only.

The workflow checks out the exact PR head commit rather than the default branch. It uses the GitHub `Development` Environment and reports the commit and URL in a PR comment. Only same-repository PR branches are eligible; fork PRs are deliberately excluded because the job needs deployment credentials.

## Configuration

The issue-comment workflow uses the repository secret `CLOUDFLARE_API_TOKEN` and the `Development` GitHub Environment variables:

- `CLOUDFLARE_ACCOUNT_ID`
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_TURNSTILE_SITE_KEY` (optional)

Production deployment uses the corresponding `Production` Environment variables. The project build script injects `VITE_SUPABASE_APP_ID` from that project's metadata. Never configure a global app ID.

Vite variables are embedded in browser assets at build time. They are not Worker runtime variables. Never put service-role keys, database passwords or Turnstile secret keys in browser variables. Worker runtime bindings and secrets belong in Wrangler configuration/Cloudflare only when the Worker itself needs them.

## Migration from Workers Builds

Before enabling the GitHub Actions deployment workflows:
1. Disable automatic production builds and branch previews in Cloudflare Workers Builds.
2. Remove old Workers Builds environment variables; GitHub Environments now own Vite build configuration.
3. Keep the existing Worker and `workers.dev` hostname. Do not delete the Worker.

A trusted adult should review cloud permissions, secrets and production deployment settings.
