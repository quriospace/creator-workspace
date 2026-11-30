# Consumer setup

Each repository created from this template owns its GitHub, Cloudflare and (when needed) Supabase resources. Never reuse another creator's credentials or database.

## 1. Create the repository

1. Use **Use this template** to create an independent repository.
2. Set `kit/manifest.json` to the canonical template repository.
3. Set a unique Worker name in `wrangler.jsonc`.
4. Protect `main`; all code changes go through reviewed PRs.

## 2. Configure GitHub and Cloudflare

1. In Cloudflare, create the Worker named in `wrangler.jsonc` and enable its `workers.dev` hostname.
2. Create a Cloudflare API token for that Worker. Use **Workers Scripts: Edit** (or the Workers **Editor** role scoped to the Worker) and **Account Settings: Read**. Creating a new Worker may require broader initial access.
3. Create GitHub Environments named `Development` and `Production`. In each environment, add secret `CLOUDFLARE_API_TOKEN` and variable `CLOUDFLARE_ACCOUNT_ID`.
4. In repository-level **Settings → Secrets and variables → Actions → Variables**, set the Production public build values used by published apps: `PRODUCTION_VITE_SUPABASE_URL`, `PRODUCTION_VITE_SUPABASE_PUBLISHABLE_KEY`, and optional `PRODUCTION_VITE_TURNSTILE_SITE_KEY`. These are public browser values, not secrets. Leave them unset when no published app needs them.
5. In the `Development` Environment, set `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and optional `VITE_TURNSTILE_SITE_KEY` to the Development Supabase project and site key. These names are separate from the Production variables, so Preview builds cannot fall back to Production values.
6. Disable Cloudflare Workers Builds automatic deployments. GitHub Actions is the only deployment controller.
7. To deploy a branch Preview, comment exactly `/preview` on an open same-repository PR. The workflow builds the PR head with Development settings, deploys using trusted default-branch Wrangler configuration, and comments with the Preview URL. Use synthetic data; Preview URLs are public unless protected separately.
8. A push to `main` deploys Production after successful workspace validation. Optionally set `WORKER_PRODUCTION_URL` in the `Production` Environment to enable the external smoke test.

Ask a trusted adult to review cloud permissions, secrets and Production deployment settings. Never paste tokens into chat or commit them to Git.

## 3. Configure optional Supabase

Follow [Backend Standard](BACKEND_STANDARD.md) for the data model, environment separation, public build variables, Auth and RLS rules.

1. Create separate Development and Production Supabase projects only when a project needs identity or persistence. Check plan limits and costs first.
2. Apply and verify migrations in Development before planning the first Production migration.
3. Use the `VITE_*` values in the Development Environment for Preview builds and the `PRODUCTION_VITE_*` repository variables for Production builds. Add the public Turnstile site key only when the app uses CAPTCHA-protected demo sign-in.
4. Keep service-role/secret keys, database passwords and the Turnstile secret out of browser variables, Git and chat. Configure the Turnstile secret only in Supabase Auth.
5. Use synthetic data in Previews. Do not copy Production data into Development.

## 4. Verify

- Confirm CI validation and the relevant build/typecheck groups pass.
- Confirm Previews use Development settings and Production uses Production settings.
- Run the manual Development RLS checks and Supabase advisors after related schema changes; see [Testing boundaries](TESTING.md).
- Distinguish a successful build/deployment action from independently verified live application behaviour.
