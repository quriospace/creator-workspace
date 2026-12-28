# Central identity for package-based applications

## Architecture

Package-based applications share one identity through a central Identity Hub. Supabase is the current identity authority, but its SDK and API details are isolated behind a provider package.

The implementation has four boundaries:

1. **Identity provider —** `@creator-workspace/provider-supabase-identity` owns the Supabase JS SDK, Auth method mapping, session/user normalization and server-side access-token validation. Its root export implements the provider-neutral browser auth contract. Its explicit `/worker` export isolates the Worker verifier so server-side consumers do not bundle the browser Supabase SDK.
2. **Identity capability —** `@creator-workspace/capability-identity` validates identity operation inputs, enforces feature flags and CAPTCHA requirements, preserves the guest user ID during upgrade, and exposes provider-neutral auth operations, the consumer session client and the consumer Worker session adapter. All public methods are exported from the package root. The Hub instantiates this capability directly; it does not currently declare it in the generic request-time runtime manifest. That composition choice does not change the service classification.
3. **Identity Hub —** the independently deployed Hub's browser site composes the identity capability with the Supabase browser provider. Its Worker imports the provider's explicit Worker verifier entry point. The Hub owns the browser session, refresh-token persistence, authentication UI and shared-cookie lifecycle.
4. **Consumer applications —** apps use the capability package's root API. They do not install Supabase credentials, create a Supabase auth client, or receive refresh tokens.

To change identity providers, implement the same provider-neutral auth contract and use the new provider from the Hub browser application. The capability and consumer applications should not need provider-specific changes.

## Authentication experience

- Continue as guest creates an anonymous identity.
- Create account and Log in use email/password.
- Upgrade guest identity adds email/password to the existing anonymous user and must preserve its user ID.
- Password recovery returns to the Hub.
- Sign out clears the Hub's local session and the shared cookie.
- Login, signup and guest authentication return to the requesting app after successful authentication.
- Manage account and Upgrade guest account remain in the Hub. When a validated `returnTo` URL is present, the Hub displays **Go to app** beside **Sign out**; the user chooses when to return. The Hub never displays an unvalidated return URL as a link.

The guest conversion flow follows Supabase's documented two-stage process:

1. Attach the email address to the current anonymous user with `updateUser({ email })`. Do not create a second user and do not set the password in this request.
2. Keep the guest session and show an explicit email-confirmation-pending state. The confirmation link returns to the Hub with the `upgrade-password` mode.
3. After the confirmation callback, refresh the provider session and verify that the same user ID is now non-anonymous. If email confirmation is disabled in Supabase, the account becomes permanent immediately and the Hub proceeds to the password step without waiting for an email.
4. Ask the user to set a password on that same account. Refresh the session again and publish the updated shared session.

While confirmation is pending, the Hub must not show the email-link form as though the request failed or ask the user to repeat it. The user ID must remain unchanged through both stages. A failed email request leaves the guest identity intact. A password is only submitted after the email has been confirmed. The password step is optional because a previous implementation may already have set one before email confirmation; in that case, the user can skip password setup and continue with the existing password.

Password recovery is a separate flow. An email rate-limit response is shown as a wait-and-retry instruction; the Hub does not automatically resend or bypass provider limits.

## Cross-app session

The Hub stores the provider session on its own origin. After authentication it validates the access token and sets a short-lived HttpOnly, Secure, SameSite=Lax cookie scoped to the shared parent domain. The cookie value is AES-GCM encrypted with a Hub-only secret. Consumer apps can forward the opaque cookie but cannot read the access token. Consumer apps never receive the refresh token.

Each consumer Worker forwards the cookie to the Hub through a Cloudflare Worker Service Binding. The synthetic request hostname is configured as `IDENTITY_HUB_HOST` so the Hub validates the request against the correct cookie parent domain. The Service Binding is the network route; the hostname is request context, not a public URL fetch.

The Hub validates every access token through the identity provider before returning a minimal user profile. The shared HttpOnly cookie contains an encrypted access/refresh-token pair. When the access token expires, the Hub uses the refresh token server-side, rotates both tokens, and renews the cookie without sending the browser through the login UI. Consumer apps check identity on page load and when the page regains focus. Protected API requests also validate the shared session through the Hub; if the access token has expired, the Hub refreshes it and rotates the encrypted cookie in that request. The consumer Worker must forward any Hub `Set-Cookie` header on its final browser-facing response, including application errors returned after authentication, so the browser does not retain a rotated-out refresh token. No timer-based polling is required. If the refresh token is no longer valid, the consumer app returns the browser to the Hub for interactive authentication.

All participating applications must be HTTPS subdomains of the configured shared cookie domain. Development uses `quriospace.workers.dev`; Production can use a custom shared domain. The Hub's redirect endpoint permits only exact HTTPS origins in `IDENTITY_ALLOWED_APP_ORIGINS`. Preview and Production currently use separate Identity Hub Workers under the same `quriospace.workers.dev` parent domain, so they must not share a cookie name. Preview uses `IDENTITY_COOKIE_NAME=cw_identity_preview` in both Identity Hub and consumer Workers; Production uses the default `cw_identity` name. This prevents one environment from overwriting or attempting to decrypt the other's shared session cookie.

## Security boundaries

- The refresh token remains in provider-managed browser storage on the Identity Hub origin. It is never passed to consumer apps or placed in a URL.
- The shared cookie is HttpOnly, Secure, SameSite=Lax, parent-domain scoped and encrypted with a Hub-only secret.
- The Hub validates access tokens through the identity provider before issuing or returning identity.
- Redirects are validated against exact HTTPS application origins; never accept arbitrary return URLs.
- The app-facing endpoint returns identity metadata only. Identity is not authorization.
- Idea Garden demonstrates app-owned Supabase data through a separate provider and capability. Its Worker uses a server-only service-role credential with mandatory user-ID filters because consumer apps do not receive a Supabase JWT. Service-role access bypasses RLS; see [Application-owned data](DATA.md) for the ownership model and explicit migration workflow.
- The shared cookie domain must be a registrable parent domain controlled by the workspace.

## Provider contract and package ownership

The provider package owns all Supabase-specific code:

- Browser client construction and persistence options.
- Mapping Supabase Auth operations to the neutral provider contract.
- Mapping provider user/session objects to stable camelCase identity objects.
- Worker-side access-token validation, including Supabase endpoint construction and sanitized provider diagnostics.

The identity capability owns generic input validation, CAPTCHA requirements, feature flags, guest-ID preservation, the consumer client and Worker session adapter. The Hub owns UI, redirects, cookie encryption and session endpoints. The consumer client owns only app-local session lookup and construction of Hub navigation URLs.

The Identity Hub application depends on the identity capability and identity provider. The provider package alone owns `@supabase/supabase-js`. Do not add Supabase SDK dependencies to other application or capability packages.

## Development configuration

Deploy `packages/apps/identity-hub` before `packages/apps/idea-garden`. The Preview workflow checks the Hub's health endpoint before deploying Idea Garden.

Identity Hub configuration:

- `IDENTITY_PROVIDER_URL` and `IDENTITY_PROVIDER_PUBLISHABLE_KEY` are provider configuration supplied to the Hub Worker.
- `IDENTITY_TURNSTILE_SITE_KEY` is a public build-time setting used by the Hub's CAPTCHA widget.
- `IDENTITY_COOKIE_DOMAIN` is the shared parent domain.
- `IDENTITY_ALLOWED_APP_ORIGINS` is the exact HTTPS origin allowlist.
- `IDENTITY_COOKIE_SECRET` is a private Worker secret of at least 32 characters.

Idea Garden configuration:

- `IDENTITY_HUB_URL` is the browser's Hub URL.
- `IDENTITY_HUB_HOST` is the Hub hostname used as request context over the Service Binding.
- `IDENTITY_HUB` is the Cloudflare Service Binding to the `identity-hub` Worker.

The Development Supabase Auth project must have anonymous and email/password sign-in enabled, Cloudflare Turnstile configured as its CAPTCHA provider, and the Hub URL allowed for email confirmation and password recovery redirects. Add `https://identity-hub.quriospace.workers.dev/**` to the Supabase Auth redirect allowlist and add the Hub hostname to the Turnstile widget's allowed hostnames. The CAPTCHA secret remains configured in Supabase; it is not sent to the Hub.

## Troubleshooting

### Turnstile challenge fails

Confirm that the Hub build uses the site key for the widget whose allowed hostnames include `identity-hub.quriospace.workers.dev`. Confirm that Supabase Auth CAPTCHA uses the matching Turnstile secret. A healthy Hub Worker does not prove that the browser challenge completed.

### Identity Hub session returns HTTP 503

The Hub returns a sanitized provider diagnostic containing the stage, error class, bounded network failure category, optional HTTP status and provider hostname. It never returns raw exception messages, access tokens, API keys or redirect locations. Confirm the provider URL and publishable key configuration before investigating the network failure.

### Idea Garden cannot reach the Hub

Check that the consumer Worker has the `IDENTITY_HUB` Service Binding and that `IDENTITY_HUB_HOST` matches the Hub hostname under the shared cookie domain. The Service Binding is not replaced by a public `workers.dev` fetch and this failure is unrelated to Supabase Auth redirect settings.


### Shared session diagnostics

The Identity Hub emits content-free reason codes when a shared session cannot be used: `cookie_absent`, `cookie_undecryptable`, `access_token_rejected`, `refresh_token_rejected` and `provider_unavailable`. Provider-unavailable events may include a bounded stage, failure category and HTTP status. Logs must never include cookie values, access or refresh tokens, or user data.


## Identity Hub asset cache contract

The Identity Hub page and its application JavaScript are served with `Cache-Control: no-store`. The page also uses a versioned application-script URL when the session payload contract changes. This prevents a browser from retaining an access-token-only client while the Worker requires both access and refresh tokens.


## Browser refresh ownership and shared-cookie publication

The Supabase browser SDK is the sole owner of browser-session refresh (`autoRefreshToken`). Ordinary Identity Hub auth-state events publish the callback's complete access/refresh pair. If the callback is incomplete, the Hub reads the provider's canonical persisted session once and publishes that pair only when it is complete and belongs to the same user.

The ordinary publication path must never call `refreshSession()`. Auth-state events can overlap with SDK-managed refresh events; manually refreshing from each publication can race Supabase's rotating refresh token and trigger repeated `/auth/v1/token?grant_type=refresh_token` requests and provider rate limits. If neither callback nor persisted state has a complete pair, publication fails without another refresh attempt. Explicit refresh remains limited to deliberate account-confirmation/password flows. Server-side refresh remains limited to an expired shared-cookie access token, with the rotated pair written back to the cookie.


The browser publication path performs a single-flight recovery only when both the auth callback and persisted provider session lack a complete pair. Concurrent auth events share one refresh attempt; a failed attempt is cached for the page lifecycle to avoid repeatedly consuming rotating refresh tokens. A complete subsequent sign-in resets that failure state. Supabase's SDK remains responsible for automatic refresh and serializes its own auth operations.
