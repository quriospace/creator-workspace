# Consumer setup: GitHub Actions, Cloudflare Workers and optional Supabase

Each repository created from this template owns its GitHub, Cloudflare and (when needed) Supabase resources. Never reuse another creator's credentials or database.

## 1. Create the repository

1. Use **Use this template** to create an independent repository.
2. Set `kit/manifest.json` to the canonical template repository.
3. Set a unique Worker name in `wrangler.jsonc`.
4. Protect `main`; all code changes go through reviewed PRs.

## 2. Configure Cloudflare and GitHub Actions

GitHub Actions is the only build/deploy controller. Cloudflare Workers serves the portfolio and project assets.

1. In Cloudflare, create the Worker with the same name as `wrangler.jsonc` and enable its `workers.dev` hostname.
2. Create a Cloudflare API token for this existing Worker. Use **Workers Scripts: Edit** (or the Workers **Editor** role scoped to this Worker) and **Account Settings: Read**. A new Worker must be created before using a narrowly scoped token; creating Workers requires broader Admin access.
3. In GitHub **Settings → Secrets and variables → Actions**, configure:
   - Repository secret: `CLOUDFLARE_API_TOKEN`
4. Create GitHub Environments named `Development` and `Production`. In each environment, add:
   - Variable: `CLOUDFLARE_ACCOUNT_ID`
   - Public build variables required by apps that use Supabase:

   | Variable | Purpose |
   |---|---|
   | `VITE_SUPABASE_URL` | Supabase Project URL |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key |
   | `VITE_TURNSTILE_SITE_KEY` | Public Turnstile site key, only for CAPTCHA-protected demo sign-in |

   Use the development Supabase project in **Development** and a separate production Supabase project in **Production**. Leave values unset when no published app needs the backend. These are public browser build values, not secrets.
5. Do not configure Cloudflare Workers Builds to build or deploy this repository. Disable its automatic production builds and branch previews before enabling the GitHub Actions deployment workflows.
6. To request a branch Preview, add a PR comment containing exactly `/preview`. The workflow accepts comments from repository owners, members or collaborators on open pull requests from branches in this same repository. It checks out the PR's exact head commit, uses the `Development` environment, builds every project in that branch and deploys one isolated Worker Preview. It then comments with the Preview URL. Comment `/preview` again after later changes to refresh the same branch Preview. There is no manual Actions dispatch and no Preview deployment on every push.
7. A push to `main` runs **Deploy Cloudflare production** after successful workspace validation. Optional: set `WORKER_PRODUCTION_URL` as a Production environment variable to enable the external smoke test in CI.

The Cloudflare token must not be pasted into chat or committed to Git. Ask a trusted adult to review cloud permissions, secrets and production deployment settings.

## 3. Supabase setup

Supabase is optional until a project needs authentication or persistent data.

1. Create one development Supabase project for this creator workspace. Use synthetic data.
2. Create a separate production project before any app stores real user data. Check current plan limits and costs with a trusted adult before provisioning.
3. Apply reviewed migrations to Development first. Preserve existing migration history; do not reset or rewrite a database to make migrations pass.
4. Use Supabase Auth for credentials and sessions. Never create a password table.
5. Use the Project URL and **publishable key** only. Never expose service-role/secret keys or database passwords in browser code.

## 4. Build-time configuration

Vite embeds `VITE_*` values into browser assets during each project build. GitHub Actions injects the selected environment's values. Worker runtime variables do not replace these build-time values.

- `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and `VITE_TURNSTILE_SITE_KEY` come from the selected GitHub Environment.
- `VITE_SUPABASE_APP_ID` is injected automatically from each project's `project.json`; never configure it globally in GitHub or Cloudflare.
- For local development, copy the project's `.env.example` to `.env.local`. Keep `.env.local` out of Git.
- Never put service-role keys, secret keys, database passwords or Turnstile secret keys in `VITE_*` variables.
- Configure the Turnstile secret only in Supabase Auth CAPTCHA settings.

## 5. Authentication and data isolation

- Keep authentication off unless the app needs it.
- Supabase Auth owns credentials, sessions and recovery.
- Store records with the stable `app_id` and authenticated `owner_id`; RLS is the authorization boundary.
- Public anonymous demo sign-in requires CAPTCHA and explicit app opt-in. Test with two independent identities.
- Anonymous identities are temporary and are not automatically cleaned up. Plan monitoring and cleanup before broad public use.

## 6. Verify

- Confirm CI type-checks and builds every React/Vite project.
- Confirm PR-comment Preview uses Development values and Production uses Production values.
- Use synthetic data in public Previews. Preview URLs are public unless Cloudflare Access is configured.
- Run manual SQL RLS checks and Supabase advisors after related schema changes.
- Distinguish GitHub build artifacts from actual deployed Worker Preview URLs.
