# Idea Garden

Idea Garden is an independently buildable React/Vite application package. It owns its UI, Supabase integration, Learning Assistant endpoint, dependencies, lifecycle hooks and Cloudflare Worker configuration.

## Build independently

From this directory:

```sh
npm install
npm run typecheck
npm run build
```

The build produces a portable static artifact in `dist/`. The application Worker entry point remains in `worker/index.ts`; Cloudflare serves the static artifact through the Worker Assets binding.

The package declares its lifecycle entry point in `package.json` under `creatorPlatform.lifecycle`. The platform invokes the exported hooks in a fixed order. Application hooks own application-specific validation, preparation, building, artifact checks, deployment preparation and post-deployment verification. The platform owns orchestration, shared utilities, artifact safety and provider deployment.

The application does not import platform runtime code. The platform package is deployment tooling, not a runtime dependency of the deployed application.

## Data and access

The browser uses the Supabase JavaScript SDK directly. Anonymous demo sign-in requires a fresh Turnstile CAPTCHA token. The app enrolls the authenticated anonymous user in the enabled `idea-garden` app and uses owner-scoped `app_records` operations. Row-level security remains the data boundary; no service-role key is shipped to the browser or Worker.

Use invented ideas only. Anonymous identities cannot be recovered after browser data is cleared or the session is lost.

## Learning Assistant

The application Worker exposes its own authenticated Learning Assistant endpoint using the Cloudflare Workers AI binding. Requests include the active Supabase access token, which the Worker validates with Supabase before inference. Conversation history remains in browser memory and only bounded recent turns are sent as context.

The AI endpoint enforces request and output bounds and uses age-appropriate educational instructions. AI-specific rate limiting, usage accounting, aggregate cost controls and an operator-controlled kill switch are not implemented. Keep access supervised and use synthetic content only.

## Configuration

The build reads `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and `VITE_TURNSTILE_SITE_KEY`. Deployment supplies `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` as Worker variables. Cloudflare credentials are supplied only to the platform provider during deployment and are not passed into application lifecycle hook contexts.

The application owns `wrangler.jsonc`, including its Worker name and AI binding. Never commit credentials or secret values.
