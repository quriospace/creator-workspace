# Identity capability

Provider-neutral identity capability for shared application identity.

The package owns generic identity input validation, CAPTCHA requirements, feature flags, guest-account conversion invariants, the consumer identity client and the consumer Worker session adapter. Supabase-specific behavior belongs to the identity provider package; the Identity Hub owns authentication UI, session persistence and shared-cookie issuance.

Import all public methods from `@creator-workspace/capability-identity`:

- `createIdentityCapability` — provider-neutral authentication operations.
- `createIdentityClient` — app-local session lookup and Identity Hub navigation URLs.
- `createIdentitySessionHandler` — consumer Worker adapter for forwarding the opaque shared cookie to the Hub.

The package exposes one functional package-root API. Browser and Worker consumers import only the methods they use; the implementation does not require a separate Worker export.
