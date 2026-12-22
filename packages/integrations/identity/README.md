# Identity integration library

Cross-application identity integration library. It is intentionally **not** a request-time runtime capability: it provides the provider-neutral identity capability and browser client used by the Identity Hub site, plus a separately exposed Worker session handler used by consumer applications.

- `@creator-workspace/identity`: provider-neutral identity operations and browser identity client.
- `@creator-workspace/identity/worker`: consumer Worker session handler.

The package declares `creatorWorkspaceIdentity` metadata rather than `creatorWorkspaceCapability`. The Identity Hub browser application composes it with the Supabase browser provider; the Identity Hub Worker uses the provider's Worker verifier. Consumer applications use the Worker entry point to forward the configured shared cookie.
