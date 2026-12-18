# Supabase identity provider

This package is the only package in the identity stack that depends on `@supabase/supabase-js` or constructs Supabase Auth requests.

## Browser provider

Import `createSupabaseIdentityProvider` from the package root and pass the configured provider URL and publishable key. It returns the provider-neutral auth contract consumed by `@creator-workspace/capability-identity`.

The contract returns normalized users (`id`, `email`, `pendingEmail`, `emailConfirmedAt`, `isAnonymous`, `createdAt`, `displayName`) and sessions (`accessToken`, `expiresAt`, `user`). It maps sign-in, signup, password recovery, password update, guest email linking, session refresh, auth-state subscriptions and sign-out to Supabase Auth.\n\nGuest conversion deliberately uses two stages: `updateUser({ email })` first, then after email confirmation and a refreshed session, `updateUser({ password })`. If email confirmation is disabled, Supabase converts the account immediately and the Hub moves directly to the password step. The provider never submits email and password together for anonymous conversion.

The provider preserves Supabase errors except that email rate-limit errors are translated into safe wait-and-retry guidance and password-reuse errors explain how to proceed without implying the guest identity was lost. It does not retry automatically or bypass provider limits.

## Worker verifier

Import `createSupabaseIdentityVerifier` from `@creator-workspace/provider-supabase-identity/worker`. It validates access tokens through the provider's Auth user endpoint and returns the same normalized user shape. Network and redirect failures carry bounded diagnostics; raw exception messages, bearer tokens, publishable keys and redirect locations are never included.

The Worker entry point is separate so server-side token verification does not bundle the browser Supabase SDK.

## Ownership

- Provider: Supabase SDK, API URLs, Auth response mapping and provider diagnostics.
- Identity capability: provider-neutral input validation, feature flags, CAPTCHA requirements and guest identity preservation.
- Identity Hub: UI, browser navigation, cookie encryption and cross-app session lifecycle.
- Consumer apps: same-origin session lookup and Hub navigation only.
