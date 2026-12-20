# Historical: Security capabilities roadmap — Turnstile and identity

> Historical roadmap: Turnstile and shared Identity Hub are implemented in the current package architecture. This document preserves the original design exploration; use [Identity](IDENTITY.md), [Creator Workspace package architecture](CREATOR_WORKSPACE_ARCHITECTURE.md) and the package capability/provider manifests as the current implementation source of truth.

## Scope

The original roadmap covered server-side Cloudflare Turnstile verification, a shared request-time access gate and a future identity design. Both Turnstile and the shared Identity Hub are now implemented in the package architecture; the remaining sections are historical design notes, not an implementation backlog.

Turnstile is an anti-abuse signal. It is not authentication, authorization, identity, or a data-access permission. The short-lived challenge session only records that a browser passed the configured anti-abuse check.

## Package responsibilities

- `@creator-workspace/capability-turnstile` defines the provider-independent capability contract. It exposes `turnstile.verify({ token, action, hostname })` and requires the narrow host service `turnstile.siteverify({ token })`.
- `@creator-workspace/provider-cloudflare-turnstile` implements the host service. It owns the fixed Cloudflare Siteverify URL, secret closure, timeout, response allowlist, and provider failure normalization.
- `@creator-workspace/runtime` owns the shared HTTP challenge/verification routes, signed session cookie, and enforcement on protected app requests. The capability itself does not know about HTTP, routing, sessions, cookies, or secrets.
- The application Worker composes these parts and declares the capability enabled in its manifest. It does not duplicate the challenge flow or security policy.

Cloudflare has two deliberately separate providers: `@creator-workspace/provider-cloudflare-deployment` implements deployment, while `@creator-workspace/provider-cloudflare-turnstile` implements the runtime `turnstile.siteverify` host service. Their separate packages prevent Wrangler and deployment-only dependencies from entering the application Worker bundle.

## End-to-end flow

1. The package application declares the Turnstile capability. It is enabled by default when declared; `config.enabled: false` is an explicit opt-out.
2. A request to an application page without a valid session is redirected to the shared runtime challenge page. Protected API requests without a session receive 403.
3. The shared challenge page renders Turnstile with the fixed `project_access` action.
4. The browser posts the challenge token to the shared verification route. The runtime derives the expected action and hostname; neither is accepted from the browser.
5. The capability validates Siteverify success, action, and hostname. Provider/network/configuration failures are unavailable and fail closed.
6. On success, the runtime issues a signed 12-hour HttpOnly, Secure, SameSite=Lax, host-only cookie bound to application ID and hostname.
7. The runtime verifies the signature, expiry, application ID, and hostname on every protected request. The API is not accessible merely because the browser received a success response.

The verification request is same-origin JSON with a bounded body. Challenge and verification responses are not cached. `/health` remains unprotected for deployment verification. Missing site key or signing secret blocks protected requests with 503.

## Runtime configuration

Set these values independently in every deployed Worker environment:

- `TURNSTILE_SITE_KEY`: public Cloudflare site key, available to the Worker for rendering the challenge.
- `TURNSTILE_SECRET_KEY`: Cloudflare Siteverify secret, configured as a Worker secret.
- `TURNSTILE_SESSION_SECRET`: independent random signing secret of at least 32 characters, configured as a Worker secret.

Do not put secrets in the application manifest, `vars`, `VITE_*` build variables, source control, logs, or responses. Use separate Preview and Production values.

## Identity remains separate

Identity requires independent decisions about the principal model, guest-to-account upgrade, session lifecycle, persistence, application isolation, authorization, recovery/deletion, and privacy. Those decisions are not established by the current package runtime. A separate design and implementation must define them. Neither identity nor Turnstile depends on the other.

## Out of scope

- Authentication, identity, account sessions, authorization, or data ownership.
- Generic multi-provider CAPTCHA abstraction.
- Replacing or migrating the legacy shared-Worker gate.
- Rate limiting, abuse budgets, or AI/cost controls.
