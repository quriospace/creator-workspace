# Consumer setup: Cloudflare hosting and optional Supabase backend

This guide is for a repository created from the Creator Workspace Kit template. Each consumer repository must connect its own GitHub, Cloudflare and (when needed) Supabase resources. Do not reuse another workspace's credentials, database or production environment.

## 1. Create and personalize the consumer repository

1. In GitHub, use **Use this template** to create a new repository under your own account or organization.
2. In the new repository, open `kit/manifest.json` and set `template_repository` to the canonical template's `OWNER/REPOSITORY`. Keep the template version and record the template commit when one is provided.
3. In `wrangler.jsonc`, change `name` to a unique Worker name using lowercase letters, digits and hyphens. Use the same name when creating the Cloudflare Worker.
4. Keep `main` protected by the repository's review process. Do not add secrets to Git.

## 2. Set up Cloudflare Workers hosting

Cloudflare Workers is the hosting layer. It serves the portfolio and project assets; it is not the database.

1. Sign in to the Cloudflare dashboard and open **Workers & Pages**.
2. Select **Create application**, choose **GitHub**, authorize the GitHub integration if prompted, and select the consumer repository.
3. Configure the Worker:
   - Production branch: `main`
   - Root directory: repository root (`/`)
   - Build command: `npm install --no-package-lock --no-audit --no-fund && npm run build:worker`
   - Deploy command: `npx wrangler deploy`
   - Preview command: `npm run build:preview && npx wrangler preview`
4. Confirm that the Worker name in Cloudflare matches `name` in `wrangler.jsonc`. Save and deploy the first build.
5. In **Settings → Build → Branch control**, enable Preview Builds. A push to `main` deploys production; other branches create previews. Review the final Cloudflare build result and open the actual Worker URL—GitHub Actions artifacts are not deployed previews.
6. Use Cloudflare's `workers.dev` hostname for the first deployment. Add a custom domain later if required.

### Optional production smoke test in GitHub Actions

The validation workflow runs its external Worker smoke test only when the repository variable `WORKER_PRODUCTION_URL` is set. Add that variable under **GitHub → Settings → Secrets and variables → Actions → Variables** and set it to the consumer Worker's full HTTPS URL. Leave it unset to run local tests only.

The separate manual workflow `.github/workflows/deploy-preview.yml` is optional. It requires:
- Secret: `CLOUDFLARE_API_TOKEN`
- Variables: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_WORKER_TAG`, `CLOUDFLARE_PREVIEW_ID`

Use the native Workers Builds branch-preview integration unless there is a specific reason to use that manual trigger.

## 3. Decide whether the project needs Supabase

Supabase is optional. Static projects and projects with no user-specific persistence do not need a Supabase project or environment variables. The template includes Supabase for the Idea Garden sample, so a consumer that does not want any backend should disable it before removing the sample/backend files: set `creator/preferences.json` to `{"schema_version":1,"preferences":{"backend":{"supabase":false}}}`, remove `projects/idea-garden` and its entry from `projects/index.json`, remove `supabase/`, and remove any Supabase environment variables from Cloudflare. The backend validator and both build paths then skip backend checks. App dependencies are installed per project, so a backend-free project does not install the Supabase SDK.

For apps that need sign-in or persistent user data, create a separate Supabase project for this workspace. Do not point unrelated creators or consumer repositories at one shared database.

1. Create a Supabase project in your own Supabase organization. Choose a region and database password; store the password in a password manager, not in Git or chat.
2. Start with a development project and synthetic data. Create a separate production project before storing real user data.
3. Install the Supabase CLI using the [official CLI instructions](https://supabase.com/docs/guides/cli).
4. If this repository does not yet contain `supabase/config.toml`, run `supabase init` from the repository root. Preserve the existing `supabase/migrations/` files.
5. Authenticate locally with `supabase login`, then link the development project:

   ```sh
   supabase link --project-ref YOUR_PROJECT_REF
   supabase db push --dry-run
   supabase db push
   ```

   Review the dry-run output before applying migrations. These migrations create the shared workspace tables and Row Level Security (RLS) policies. If the target database already contains schema or migration history, stop and reconcile it first; do not reset or rewrite an existing database to make the command pass.

6. Only when using the Idea Garden sample, apply `supabase/seeds/idea_garden.sql` after reviewing it. It registers that sample app and enables its demo access. Do not seed it for unrelated apps.
7. In the Supabase dashboard, copy the Project URL and **publishable key** from the project's API settings. Do not use a secret/service-role key in browser code.

## 4. Configure app environment variables

Vite's `VITE_*` values are embedded in browser assets at build time. They are public configuration, not secrets.

For an app using the shared Supabase helpers, configure these in Cloudflare Workers Builds as build variables for both Production and Preview environments:

| Variable | Value |
|---|---|
| `VITE_SUPABASE_URL` | Supabase Project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key |
| `VITE_SUPABASE_APP_ID` | Stable project ID from `projects/<id>/project.json` |
| `VITE_TURNSTILE_SITE_KEY` | Public Turnstile site key; only for anonymous demo sign-in |

Use the development Supabase project and synthetic data for Preview. Use the separate production Supabase project for Production. Set the variables in the relevant Workers Builds environment/build settings; runtime-only Worker variables do not replace Vite build-time variables.

For local development, copy the app's `.env.example` to `.env.local` and fill in the matching development values. Keep `.env.local` out of Git.

## 5. Configure authentication only when the app needs it

Authentication defaults to off. Enable only the method declared in the project's `capabilities` metadata.

### Permanent user accounts

- Configure only the required Supabase Auth provider(s).
- Keep public registration disabled until the app's signup, verification, recovery and abuse controls are ready.
- Set the Supabase Auth **Site URL** and allowed redirect URLs to the exact consumer app origins that need them.
- Do not create a custom password table. Supabase Auth owns credentials, sessions and recovery.

### Anonymous demo access

Use this only for an explicitly designated demo app:

1. Create a Cloudflare Turnstile widget and allow the hostnames used by the local, preview and production environments.
2. In Supabase, enable anonymous sign-ins and enable CAPTCHA protection under **Authentication → Bot and Abuse Protection**. Select Cloudflare Turnstile and enter the Turnstile **secret key** there.
3. Put only the Turnstile **site key** in `VITE_TURNSTILE_SITE_KEY`.
4. Keep demo access disabled by default for every app except the explicitly approved demo app. Review the app's RLS policies and test with two independent identities.

Anonymous users are temporary identities, not recoverable accounts. Supabase does not automatically clean them up. Define abuse monitoring and a cleanup process before broad public use.

## 6. Verify before using real data

- Confirm the Worker production build and at least one non-main branch preview succeed.
- Confirm Preview points to the development Supabase project and Production points to the separate production project.
- Run the repository validation and Playwright tests.
- Run the SQL schema/RLS checks against the intended development database and verify that two users cannot read or change each other's records.
- Review Supabase security and performance advisors after schema changes.
- Use synthetic data in public previews. Do not store real user data until production configuration, access policies, backup and recovery expectations have been reviewed.

## Official references

- [Cloudflare Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/)
- [Workers Builds configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)
- [Workers branch previews](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/)
- [Supabase CLI](https://supabase.com/docs/guides/cli)
- [Deploy database migrations](https://supabase.com/docs/guides/deployment/database-migrations)
- [Supabase Auth CAPTCHA](https://supabase.com/docs/guides/auth/auth-captcha)
- [Supabase anonymous sign-ins](https://supabase.com/docs/guides/auth/auth-anonymous)
- [Supabase Auth redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)
