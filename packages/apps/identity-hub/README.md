# Creator Workspace Identity Hub

The Identity Hub is the central Supabase Auth authority for package-based applications. It owns the Supabase browser client and its refresh-token persistence. Consumer applications never receive or persist Supabase refresh tokens.

## Shared session model

- The Hub uses Supabase Auth for anonymous identity, email/password registration, login, password recovery and guest-account upgrade.
- After authentication, the Hub validates the Supabase access token server-side and sets a short-lived HttpOnly, Secure, SameSite=Lax cookie scoped to the configured parent domain.
- The cookie value is AES-GCM encrypted with the Hub-only IDENTITY_COOKIE_SECRET. Consumer Workers can forward the opaque cookie but cannot read the Supabase access token.
- Consumer app Workers forward only that cookie to the Hub's /api/session endpoint. The Hub decrypts and validates the access token with Supabase and returns a minimal user profile.
- The cookie contains only the short-lived Supabase access token; the refresh token remains in Supabase JS storage on the Hub origin. When the access token expires, the app returns the browser to the Hub, which refreshes its session and renews the shared cookie.
- Logout at the Hub clears the shared cookie and the Hub's local Supabase session. Apps refresh identity on page load and focus.

All participating app hosts must be HTTPS subdomains of the configured cookie domain. The Development deployment currently uses the quriospace.workers.dev parent domain. Production can use a custom shared domain without changing the identity package.

## Security

- Never pass a Supabase refresh token to consumer applications or put it in a URL.
- The Hub validates every access token with Supabase before setting or returning identity.
- The shared cookie is HttpOnly, Secure, SameSite=Lax, parent-domain scoped, and encrypted with a secret available only to the Hub.
- Redirects are restricted to exact HTTPS origins in IDENTITY_ALLOWED_APP_ORIGINS.
- The browser-visible identity profile is not authorization. Database access must later enforce user and application ownership server-side with RLS.
- Supabase CAPTCHA is configured in Supabase Auth with Cloudflare Turnstile. The Turnstile widget's allowed hostnames must include the Identity Hub origin. The CAPTCHA secret stays in Supabase; only the public site key is included in the Hub build.

## Deployment

Deploy packages/apps/identity-hub before deploying consumer applications. Configure:
- SUPABASE_URL
- SUPABASE_PUBLISHABLE_KEY
- SUPABASE_TURNSTILE_SITE_KEY (build-time public setting)
- IDENTITY_COOKIE_DOMAIN
- IDENTITY_ALLOWED_APP_ORIGINS
- IDENTITY_COOKIE_SECRET (private Worker secret, at least 32 characters)

The Hub's public URL is then supplied to each consumer app as IDENTITY_HUB_URL at build time and IDENTITY_SERVICE_URL at Worker runtime.

## Shared-session troubleshooting

When the Hub cannot create the shared cookie, the page now displays the specific safe error returned by `POST /api/session`:
- **Identity cookie encryption is not configured**: check that the `IDENTITY_COOKIE_SECRET` Worker secret was installed on the Hub and contains at least 32 characters.
- **Supabase identity validation is temporarily unavailable**: the browser-visible error includes a compact sanitized diagnostic code, and the response includes a structured `diagnostic` object (`stage`, `errorType`, `causeType`, and `causeCode`) and the same fields are written to Worker logs. The stage distinguishes URL construction, the outbound fetch, redirect handling and response parsing. The diagnostic includes the configured Supabase hostname (not its path or credentials), a bounded failure category (`dns`, `connection`, `timeout`, `tls` or `unknown`), and an HTTP status when the upstream redirects. Redirects are not followed, so the access-token bearer header is never forwarded to a redirected host. Raw exception messages, redirect locations, Supabase URLs, access tokens and keys are deliberately excluded. Confirm that the reported hostname is the intended project before investigating network connectivity.
- **The shared identity cookie could not be encrypted**: the Hub's encryption operation failed after token validation; inspect the Worker runtime configuration and logs.

A successful `/health` response only confirms that the Worker is serving requests. It does not exercise Supabase token validation or shared-cookie creation.
