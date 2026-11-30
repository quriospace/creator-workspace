# Cloudflare Workers hosting and previews

## Standard deployment

Use one Cloudflare Worker with Static Assets for the portfolio and published project releases. GitHub is the source of truth and GitHub Actions is the only build/deploy controller.

- Production: pushes to `main` run `npm run build:worker` followed by `npx wrangler deploy`.
- Preview: run **Actions → Deploy Cloudflare branch preview** manually at a review checkpoint. It runs `npm run build:preview` and `npx wrangler preview` for the selected branch.
- Do not enable Cloudflare Workers Builds automatic production builds or branch previews; that would create a second deployment controller.
- `WORKER_PRODUCTION_URL` is an optional GitHub repository variable used only by the external CI smoke test.

## Preview behavior

Each Preview is an isolated branch environment under the same Worker, with its own URL. The Preview name defaults to the Git branch name. A Preview build includes every project folder present in that branch, not only the project changed by the task. Different branches have independent Previews.

Avoid automatic Preview deployments on every push. Build a Preview only when a branch is ready for human review. Preview URLs are public unless Cloudflare Access is configured; use synthetic data only.

## Configuration

GitHub Actions selects the `Production` or `Development` GitHub Environment and injects these Vite build-time values:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_TURNSTILE_SITE_KEY` (optional)

The project build script injects `VITE_SUPABASE_APP_ID` from that project's metadata. Never configure a global app ID.

Vite variables are embedded in browser assets at build time. They are not Worker runtime variables. Never put service-role keys, database passwords or Turnstile secret keys in browser variables. Worker runtime bindings and secrets belong in Wrangler configuration/Cloudflare only when the Worker itself needs them.

## Migration from Workers Builds

Before enabling the GitHub Actions deployment workflows:
1. Disable automatic production builds and branch previews in Cloudflare Workers Builds.
2. Remove old Workers Builds environment variables; GitHub Environments now own Vite build configuration.
3. Keep the existing Worker and `workers.dev` hostname. Do not delete the Worker.

A trusted adult should review cloud permissions, secrets and production deployment settings.
