# Cloudflare Workers hosting and previews

## Standard
Use one Cloudflare Worker with Static Assets for the portfolio and project releases. GitHub is the source of truth; Workers Builds handles production deployments and deliberate branch previews. Do not add parallel GitHub Pages or Cloudflare Pages deployment paths.

Production build: `npm install --no-package-lock --no-audit --no-fund && npm run build:worker`, deploy: `npx wrangler deploy`.

Preview build: `npm install --no-package-lock --no-audit --no-fund && npm run build:preview`, deploy: `npx wrangler preview`.

## Preview policy
Avoid building every intermediate commit. Use the deliberate preview workflow at review checkpoints, verify Cloudflare's final build status and open the preview URL. GitHub Actions artifacts are not deployed previews. Preview URLs are public unless access protection is configured; use synthetic data only.

## Environment separation
- Preview uses the development Supabase project and synthetic identities.
- Production must use a separate Supabase project before real user data is stored.
- React/Vite browser variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_APP_ID`, optional `VITE_TURNSTILE_SITE_KEY`.
- These values are public. Never put service-role keys, database passwords or Turnstile secret keys in Vite variables.
- A Turnstile site key is public. Its secret belongs only in Supabase Auth CAPTCHA settings.

## Adult review
A trusted adult should create/configure cloud tokens and repository secrets, approve public preview/auth settings and review production deployments. Never paste tokens into chat or commit them.
