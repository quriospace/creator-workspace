# Changelog

## 0.1.0
- Introduce the canonical provider-neutral text-generation request and result contract.
- Add a server-side generation service with a Native Workers AI role-based messages adapter.
- Normalize finish reasons, token usage and provider errors where available.
- Add bounded input validation and deterministic fake-provider tests.
- Keep the capability disabled by default and expose no public inference route.
