# Idea Garden

A package-based reference application demonstrating the shared runtime, Turnstile access gate, and Supabase anonymous identity.

## Identity

The browser uses the reusable `@creator-workspace/capability-identity` package with an application-owned Supabase client. Anonymous sign-in requires a fresh Cloudflare Turnstile CAPTCHA token configured in Supabase Auth. The browser persists the Supabase session and restores it on reload.

The Supabase URL, publishable key and CAPTCHA site key are public build configuration. Never put a service-role key, CAPTCHA secret or other private credential in the browser build. Configure the Turnstile CAPTCHA secret in Supabase Auth; it is separate from the Worker Siteverify secret and session-signing secret.

Anonymous identity is not authorization. Database access, persistence, RLS and membership policy are deliberately not included in this change. Do not treat a client-provided user ID as proof of ownership.

The identity package exposes a disabled-by-default account-upgrade operation based on Supabase Auth `updateUser`, which preserves the anonymous user's ID. The UI does not expose account registration or sign-in yet; that is a later identity UX decision. Supabase Auth's anonymous-user cleanup and abuse controls must be addressed before broad public access.

## Build independently

Run `npm install`, `npm test`, and `npm run build` from this directory. The build bundles the browser entry and writes only the public Supabase/Auth CAPTCHA configuration into `dist/config.js`.
