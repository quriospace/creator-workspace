# Central identity for package-based applications

## Architecture

Supabase Auth is the single identity authority. Package-based applications do not create independent Supabase clients or persist their own refresh tokens.

The architecture has three pieces:

1. The reusable identity capability and consumer client define the app-facing identity contract.
2. The Identity Hub is a separately deployed application. It owns the Supabase browser session, refresh-token persistence, anonymous identity, email/password signup and login, guest-account upgrade, password recovery and sign-out.
3. Each consumer app Worker forwards the shared identity cookie to the Hub through a Cloudflare Worker Service Binding. The Hub validates the access token with the identity authority and returns a minimal user profile to that app.

## Cross-app session

The Hub stores the Supabase session on its own origin. After authentication it validates the access token against Supabase and sets a short-lived HttpOnly, Secure, SameSite=Lax cookie scoped to the shared parent domain. The cookie value is AES-GCM encrypted with a Hub-only secret. Consumer apps can forward the opaque cookie but cannot read the Supabase access token. Consumer apps never receive the refresh token.

The cookie contains only the short-lived Supabase access token. If it expires, the consumer app sends the browser back to the Hub; the Hub restores and refreshes its own Supabase session and renews the shared cookie. Logout at the Hub clears the shared cookie and the Hub's local Supabase session. Consumer apps re-check identity on page load and when the page regains focus.

All participating applications must be HTTPS subdomains of the configured cookie domain. The Development setup uses identity-hub.quriospace.workers.dev and the shared quriospace.workers.dev parent. A production custom domain can replace this configuration. The Hub's redirect endpoint allows only exact HTTPS origins listed in IDENTITY_ALLOWED_APP_ORIGINS.

## User experience

- Continue as guest creates a Supabase anonymous user.
- Create account creates an email/password user.
- Log in authenticates an existing email/password user.
- A guest can upgrade to email/password without changing the Supabase user ID.
- Password recovery returns to the central Hub.
- Sign out clears the central session so other apps stop recognizing it.
- A successful auth flow returns the user to the requesting app.

Supabase email confirmation and password recovery redirect URLs must be permitted by the Supabase Auth redirect allowlist. For Development, add https://identity-hub.quriospace.workers.dev/**. Configure Supabase Auth CAPTCHA to use Cloudflare Turnstile; the CAPTCHA secret remains in Supabase. The Cloudflare Turnstile widget's allowed hostnames must include identity-hub.quriospace.workers.dev as well as any app origins that render their own widgets. The Hub sends a fresh CAPTCHA token with anonymous sign-in, signup, password login, password recovery and account upgrade.

## Security boundaries

- The refresh token remains in Supabase JS storage on the Identity Hub origin. It is never passed to consumer apps or placed in a URL.
- The shared cookie is HttpOnly, Secure, SameSite=Lax, parent-domain scoped and encrypted with a Hub-only secret.
- The Hub validates every access token with Supabase before issuing or returning identity.
- Redirects are checked against exact HTTPS application origins; never accept arbitrary return URLs.
- The app-facing endpoint returns only user identity metadata. This is not authorization.
- Database access, user-owned data, memberships and application permissions remain deferred. Later database integration must enforce ownership and authorization server-side with RLS.
- The shared cookie domain must be a registrable parent domain controlled by the workspace. All apps must remain beneath that domain.

## Worker-to-Worker routing and Development configuration

Idea Garden declares a Cloudflare Service Binding named `IDENTITY_HUB` targeting the Worker service `identity-hub` in its `wrangler.jsonc`. Its session handler calls `env.IDENTITY_HUB.fetch()` and forwards only the opaque `cw_identity` cookie. It does not make a public `workers.dev` URL request and does not need an `IDENTITY_SERVICE_URL` runtime variable. The binding is an infrastructure connection, not an application capability or a Supabase setting.

Deploy packages/apps/identity-hub before packages/apps/idea-garden so the target Worker exists. The Preview workflow checks the Hub's public health endpoint before deploying Idea Garden. The public Hub URL remains the browser's authentication/redirect destination; server-to-server session requests use the Service Binding.

The Development workflow configures:
- Identity Hub browser URL: https://identity-hub.quriospace.workers.dev
- Shared cookie domain: quriospace.workers.dev
- Allowed consumer origin: https://idea-garden.quriospace.workers.dev

The Hub build uses the public Supabase URL, publishable key and Turnstile site key. Its Worker receives the Supabase URL and publishable key as runtime variables and IDENTITY_COOKIE_SECRET as a Worker secret. No Supabase service-role key or CAPTCHA secret is needed by the Hub Worker.


## Provider isolation

The consumer-facing identity client and Worker session handler are provider-neutral: consumer apps do not import the Supabase SDK or hold Supabase credentials.

The current Hub-side implementation is not yet fully provider-isolated. The identity capability currently accepts a Supabase client and calls Supabase-specific Auth methods, while the Hub creates that client directly. Before this architecture is considered complete, move the Supabase SDK and its method mapping into a dedicated `provider-supabase-auth` package. The identity capability should depend on a stable provider-neutral auth contract, and the Hub should consume that contract rather than importing Supabase directly. This keeps Supabase replaceable without changing the Hub's identity flows or any consumer app.

## Troubleshooting

### Turnstile challenge request returns HTTP 401

A request to `challenges.cloudflare.com/cdn-cgi/challenge-platform` fails before Supabase Auth can process the signup or login. First check the Cloudflare Turnstile widget configuration:

- Add `identity-hub.quriospace.workers.dev` to the widget's allowed hostnames. The Hub is where the identity CAPTCHA is rendered.
- Confirm the Hub build uses the site key belonging to that same widget.
- Confirm Supabase Auth CAPTCHA is configured with the matching Turnstile secret.
- Retry and note the Cloudflare error code shown by the Hub if the widget's error callback fires. The code is more useful than the generic 401 alone.

A successful Hub page load or health check does not prove that the Turnstile widget can complete its browser challenge.

### Idea Garden cannot reach the Identity Hub

The consumer Worker must be deployed with the `IDENTITY_HUB` Service Binding targeting the `identity-hub` Worker service. A missing binding returns HTTP 503 with `x-cw-identity-error: hub-service-binding-missing`. An upstream status is returned with `x-cw-identity-upstream-status`. Do not configure Supabase redirect URLs to solve a Worker-to-Worker routing failure; those URLs only govern browser authentication redirects.

### Identity Hub Supabase validation returns HTTP 503

The Hub's `POST /api/session` response includes a sanitized `diagnostic` object when the Supabase Auth user-validation request throws. The same fields are written to the Identity Hub Worker logs:

- `stage`: `url`, `fetch`, or `response`, identifying which part of validation failed.
- `errorType`: exception class (for example, `TypeError`).
- `causeType`: underlying cause class when available.
- `causeCode`: machine-readable network error code when available (for example, `ECONNRESET`).

These fields intentionally exclude raw exception messages, request URLs, access tokens and API keys. Use the cause code and exception types to identify DNS, connection, TLS or upstream failures. If the cause fields are absent, inspect the Worker log entry and verify that the runtime supports exposing a structured cause for the thrown error. Do not enable raw exception logging or return credentials to the browser.

### Idea Garden config.js syntax error

The Hub URL is emitted as a JavaScript module during the Idea Garden build. The build must write a real newline after the module export, not the two literal characters `\\n`. The lifecycle test imports the generated module so malformed JavaScript is caught before deployment.

Idea Garden's deployed revision is reported through a Worker runtime binding. The deployment verifier retries the health check briefly because a successful Cloudflare deployment can become visible at the edge after the deployment command returns.
