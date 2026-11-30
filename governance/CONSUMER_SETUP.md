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
3. In GitHub **Settings → Secrets and variables → Actions**, add repository secret `CLOUDFLARE_API_TOKEN`.
4. Create GitHub Environments named `Development` and `Production`. Add `CLOUDFLARE_ACCOUNT_ID` to each environment.
5. Disable Cloudflare Workers Builds automatic deployments. GitHub Actions is the only deployment controller.
6. To deploy a branch Preview, comment exactly `/preview` on an open same-repository PR. The workflow builds the PR head with Development settings, deploys using trusted default-branch Wrangler configuration, and comments with the Preview URL. Use synthetic data; Preview URLs are public unless protected separately.
7. A push to `main` deploys Production after successful workspace validation. Optionally set `WORKER_PRODUCTION_URL` in Production to enable the external smoke test.

Ask a trusted adult to review cloud permissions, secrets and Production deployment settings. Never paste tokens into chat or commit them to Git.

## 3. Configure optional Supabase

Follow [Backend Standard](BACKEND_STANDARD.md) for the data model, environment separation, public build variables, Auth and RLS rules.

1. Create separate Development and Production Supabase projects only when a project needs identity or persistence. Check plan limits and costs first.
2. Apply and verify migrations in Development before planning the first Production migration.
3. In each matching GitHub Environment, set the Supabase Project URL and publishable key needed by the app. Add the public Turnstile site key only when the app uses CAPTCHA-protected demo sign-in.
4. Keep service-role/secret keys, database passwords and the Turnstile secret out of browser variables, Git and chat. Configure the Turnstile secret only in Supabase Auth.
5. Use synthetic data in Previews. Do not copy Production data into Development.

## 4. Verify

- Confirm CI validation and the relevant build/typecheck groups pass.
- Confirm Previews use Development settings and Production uses Production settings.
- Run the manual Development RLS checks and Supabase advisors after related schema changes; see [Testing boundaries](TESTING.md).
- Distinguish a successful build/deployment action from independently verified live application behaviour.
