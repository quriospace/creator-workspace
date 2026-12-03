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
3. In repository-level **Settings → Secrets and variables → Actions**, add the repository secret `CLOUDFLARE_API_TOKEN` and repository variable `CLOUDFLARE_ACCOUNT_ID`. The same Cloudflare account and token are used by Preview and Production deployment jobs; workflows expose the token only to the deployment command step.
4. In repository-level **Settings → Secrets and variables → Actions → Variables**, set `PRODUCTION_VITE_SUPABASE_URL`, `PRODUCTION_VITE_SUPABASE_PUBLISHABLE_KEY`, and optional `PRODUCTION_VITE_TURNSTILE_SITE_KEY` for published apps. Set `DEVELOPMENT_VITE_SUPABASE_URL`, `DEVELOPMENT_VITE_SUPABASE_PUBLISHABLE_KEY`, and optional `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY` for Preview builds. These are public browser values, not secrets. Leave optional values unset when not used.
5. Create a GitHub Environment named `Production` and configure its required reviewers or deployment branch restrictions as desired. It is used only by the Production deploy job as a protection/approval boundary; no build configuration or Cloudflare credentials are stored in the Environment.
6. Disable Cloudflare Workers Builds automatic deployments. GitHub Actions is the only deployment controller.
7. To deploy a branch Preview, comment exactly `/preview` on an open same-repository PR. The workflow builds the PR head with Development settings, deploys using trusted default-branch Wrangler configuration, and comments with the Preview URL. Use synthetic data; Preview URLs are public unless protected separately.
8. A push to `main` deploys Production after successful workspace validation. Set repository variable `WORKER_PRODUCTION_URL` to enable the external Production smoke test.

Ask a trusted adult to review cloud permissions, secrets and Production deployment settings. Never paste tokens into chat or commit them to Git.

## 3. Configure optional Supabase

Follow [Backend Standard](BACKEND_STANDARD.md) for the data model, environment separation, public build variables, Auth and RLS rules.

1. Create separate Development and Production Supabase projects only when a project needs identity or persistence. Check plan limits and costs first.
2. Apply and verify migrations in Development before planning the first Production migration.
3. Use the `DEVELOPMENT_VITE_*` repository variables for Preview builds and the `PRODUCTION_VITE_*` repository variables for Production builds. Add the public Turnstile site key only when the app uses CAPTCHA-protected demo sign-in.
4. Keep service-role/secret keys, database passwords and the Turnstile secret out of browser variables, Git and chat. Configure the Turnstile secret only in Supabase Auth.
5. Use synthetic data in Previews. Do not copy Production data into Development.

## 4. Configure optional Kit AI

Kit AI uses the existing Cloudflare Worker and Workers AI binding. It requires no model API key, separate server, database, or new provider account. It is disabled by default (`AI_ENABLED` is `false` in `wrangler.jsonc`), so adding the capability does not start inference.

- Before enabling AI for a project, ensure its endpoint has suitable identity or bot protection; the rate limiter is approximate and the endpoint is otherwise publicly reachable. Then set `AI_ENABLED` to `true` in trusted `wrangler.jsonc` and deploy the Worker.
- AI inference runs only when `AI_ENABLED` is `true` and a project calls the shared `kitAI.generate()` client.
- The kit Worker applies request-size, output-token and approximate per-IP rate limits. The rate limiter is not a strict global spending cap.
- Cloudflare currently includes 10,000 Workers AI Neurons per day at no charge. To keep inference from generating overage charges, use the Workers Free plan and do not enable paid fallbacks or prepaid AI Gateway credits. On Workers Paid, usage above the free allocation is billed.
- Check the current Cloudflare plan and Workers AI pricing before enabling AI for real users. Keep prompts free of student names, contact details, credentials and unrelated personal information.
- No AI conversation history is stored by the kit.

See [Kit AI standard](AI_STANDARD.md) for the API contract, privacy and safety rules.

## 5. Verify

- Confirm CI validation and the relevant build/typecheck groups pass.
- Confirm Previews use Development settings and Production uses Production settings.
- Run the manual Development RLS checks and Supabase advisors after related schema changes; see [Testing boundaries](TESTING.md).
- Distinguish a successful build/deployment action from independently verified live application behaviour.
