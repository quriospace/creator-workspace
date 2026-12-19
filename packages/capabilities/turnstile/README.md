# Turnstile capability

A provider-independent server-side Cloudflare Turnstile verification contract for package-based Creator Workspace applications.

## Responsibilities

The capability exposes `turnstile.verify({ token, action, hostname })`. It validates the token through the narrow host service `turnstile.siteverify({ token })`, then requires Siteverify success and exact action and hostname matches.

It does not know about Cloudflare URLs, secrets, HTTP requests, cookies, sessions, routing, widgets, or application middleware. Those concerns belong to the host-service provider and shared runtime respectively.

## Contract

- ID: `turnstile`
- Package: `@creator-workspace/capability-turnstile`
- Version: `1.0.0`
- Required host service: `turnstile.siteverify`
- Provided application service: `turnstile.verify`

Results are `verified`, `rejected` with a bounded reason, or `unavailable`. Invalid input is rejected before the host service is called. Tokens are bounded to 2,048 characters. The capability never returns the token, secret, or provider payload.

The capability is deliberately Turnstile-specific. It does not attempt to define a speculative generic CAPTCHA abstraction.

## Composition

The application Worker composes the capability through `@creator-workspace/runtime` and supplies the required host service. The Cloudflare implementation lives in the separate `@creator-workspace/provider-cloudflare-turnstile` package; the capability itself remains unaware of that implementation.

The shared runtime's `createTurnstileGate` consumes the provided `turnstile.verify` service. It owns the challenge page, verification route, signed session cookie, and enforcement on protected application requests. Applications opt into the shared gate through their manifest and do not reimplement its HTTP or session behavior.

## Secrets

The Cloudflare Turnstile provider receives `TURNSTILE_SECRET_KEY` from the Worker secret binding. The runtime receives the public `TURNSTILE_SITE_KEY` and a separate `TURNSTILE_SESSION_SECRET` (at least 32 characters) for signing the short-lived access cookie. None of these values belongs in the browser bundle or application manifest. Provision separate values for each deployment environment.

A successful challenge grants only a short-lived anti-abuse access session. It is not identity, authentication, authorization to user data, rate limiting, or a cost-control mechanism.
