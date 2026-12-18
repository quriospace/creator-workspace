# Supabase identity provider

This package is the only package in the identity stack that depends on `@supabase/supabase-js` or constructs Supabase Auth requests.

## Browser provider

Import `createSupabaseIdentityProvider` from the package root and pass the configured provider URL and publishable key. It returns the provider-neutral auth contract consumed by `@creator-workspace/capability-identity`.

The contract returns normalized users (`id`, `email`, `isAnonymous`, `createdAt`, `displayName`) and sessions (`accessToken`, `expiresAt`, `user`). It maps sign-in, signup, password recovery, password update, guest upgrade, auth-state subscriptions and sign-out to Supabase Auth.

The provider preserves Supabase errors except for the known password-reuse response during guest upgrade, which is converted into safe actionable guidance. It does not retry with another identity or replace the guest user.

## Worker verifier

Import `createSupabaseIdentityVerifier` from `@creator-workspace/provider-supabase-identity/worker`. It validates access tokens through the provider's Auth user endpoint and returns the same normalized user shape. Network and redirect failures carry bounded diagnostics; raw exception messages, bearer tokens, publishable keys and redirect locations are never included.

The Worker entry point is separate so server-side token verification does not bundle the browser Supabase SDK.

## Ownership

- Provider: Supabase SDK, API URLs, Auth response mapping and provider diagnostics.
- Identity capability: provider-neutral input validation, feature flags, CAPTCHA requirements and guest identity preservation.
- Identity Hub: UI, browser navigation, cookie encryption and cross-app session lifecycle.
- Consumer apps: same-origin session lookup and Hub navigation only.
