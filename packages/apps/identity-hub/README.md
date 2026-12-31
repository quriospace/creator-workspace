# Creator Workspace Identity Hub

The Identity Hub is the central authentication application for package-based applications. It composes the provider-neutral identity capability with the Supabase identity provider. The Hub hosts the browser session and owns the authentication UI and shared-cookie lifecycle; the Supabase browser SDK alone persists and rotates provider refresh tokens.

## Package boundaries

- `@creator-workspace/capability-identity` defines provider-neutral identity operations, validation, CAPTCHA requirements and guest-upgrade behavior.
- `@creator-workspace/provider-supabase-identity` owns the Supabase SDK, Auth method mapping, normalized user/session objects and Worker access-token verification.
- The Hub browser application composes the identity capability with the provider's browser API. Its Worker imports the provider's explicit `/worker` verifier entry point. The Hub does not import the Supabase SDK directly.
- Consumer applications use only the identity client and Worker session handler; they do not persist provider refresh tokens.

## User experience

Login, signup and guest authentication return to the requesting application after successful authentication. Manage account and Upgrade guest account remain on the Hub. If a validated `returnTo` URL is present, **Go to app** appears beside **Sign out** so the user can choose when to return.

Guest conversion follows Supabase's two-stage process: the Hub first links an email to the current anonymous user, then waits for email confirmation. When email confirmation is enabled, the confirmation callback reads the session managed by the Supabase SDK, verifies the same user ID is now permanent, and then asks the user to set a password. If the Supabase project has email confirmation disabled, the email link is immediate and the Hub proceeds directly to the password step. The pending state is explicit and does not invite resubmitting the email form. The Hub never creates a replacement user to preserve guest data. Password setup after confirmation is optional for accounts that already received a password during an earlier attempt; those users can skip the step.

Password recovery remains separate. Email rate-limit errors explain that the user must wait before requesting another message.

## Shared session model

- After authentication, the Hub validates the provider access token and sets an HttpOnly, Secure, SameSite=Lax cookie scoped to the configured parent domain. The cookie persists for up to 30 days, while the embedded access token expires independently and is validated on every Hub request.
- The cookie value contains only the access token, AES-GCM encrypted with the Hub-only `IDENTITY_COOKIE_SECRET`.
- Consumer Workers forward only the opaque cookie to the Hub through a Cloudflare Service Binding.
- The Hub decrypts and validates the access token through the identity provider and returns a minimal user profile; the Hub Worker never refreshes provider sessions.
- The Supabase browser SDK alone owns refresh-token persistence and rotation on the Hub origin. Its `TOKEN_REFRESHED` event causes the Hub to republish the current access token into the shared cookie. The refresh token is never exposed through the provider-neutral contract, sent to the Hub Worker or consumer applications, or placed in a URL.
- Logout clears the Hub's local provider session and the shared cookie.

All participating app hosts must be HTTPS subdomains of the configured cookie domain. Development uses `quriospace.workers.dev`; Production can use a custom shared domain.

## Security

- Never pass a provider refresh token to consumer applications or put it in a URL.
- Validate every access token before issuing or returning identity.
- Keep the shared cookie HttpOnly, Secure, SameSite=Lax, parent-domain scoped and encrypted with a Hub-only secret.
- Validate return URLs against exact HTTPS origins in `IDENTITY_ALLOWED_APP_ORIGINS`.
- The browser-visible identity profile is not authorization. Database access must later enforce user and application ownership server-side with RLS.
- Supabase CAPTCHA is configured in Supabase Auth with Cloudflare Turnstile. The CAPTCHA secret stays in Supabase; only the public site key is included in the Hub build.

## Build and deployment

Install the npm workspace dependency graph from the repository root, then use the platform CLI or app-owned scripts:

```sh
npm install --ignore-scripts --no-audit --no-fund
cw test --app identity-hub
cw build --app identity-hub
cw workflow deploy --app identity-hub --profile preview
```

The app declares separate `preview` and `production` profiles. Preview uses `wrangler.preview.jsonc` and the Development GitHub Environment; Production uses `wrangler.jsonc` and the protected Production GitHub Environment. The deployment operation consumes an already-built `dist/` artifact. It does not run app build code while deployment credentials are present.

Build-time public settings use `APP_CONFIG_IDENTITY_PROVIDER_URL`, `APP_CONFIG_IDENTITY_PROVIDER_PUBLISHABLE_KEY` and `APP_CONFIG_IDENTITY_TURNSTILE_SITE_KEY`. Runtime Worker variables are `IDENTITY_PROVIDER_URL`, `IDENTITY_PROVIDER_PUBLISHABLE_KEY`, `IDENTITY_COOKIE_DOMAIN` and `IDENTITY_ALLOWED_APP_ORIGINS`. `IDENTITY_COOKIE_SECRET` is a private Worker secret of at least 32 characters. Preview and Production use separate cookie-domain/profile configuration and credentials.

The consumer app also configures the Hub browser URL and `IDENTITY_HUB_HOST` for the Service Binding request context. See [Platform operations](../../../docs/PLATFORM_OPERATIONS.md).
