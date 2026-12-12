# PR Preview environment

A `/preview` request builds the prospective merge commit, includes every registered project and pinned capability, deploys an isolated Worker with trusted default-branch configuration, and runs deployed UI smoke tests. Production is independently configured and is not deployed by this workflow.

## Configuration and isolation

- Each PR receives an isolated Worker Preview named `pr-<number>`.
- PR source is built without Cloudflare credentials; the deploy job checks out trusted configuration.
- Use Development Supabase public build values and separately provisioned Preview resources only. Never reuse Production credentials or resources.
- `wrangler.preview.jsonc` owns Preview bindings and variables; `wrangler.jsonc` remains the Production configuration.
- Project UI pages and project APIs are protected by the shared Turnstile gate by default. The Preview Worker requires `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` and `TURNSTILE_SESSION_SECRET`; the latter two are Worker secrets. Missing configuration fails closed. Both `/mcp` (Streamable HTTP) and `/sse` (legacy SSE, including `/sse/message`) require OAuth 2.1 bearer tokens. The OAuth authorization page requires a Turnstile challenge and the shared passphrase; the project UI cookie does not authorize MCP. Use synthetic, disposable, non-sensitive content only.

## Integrations

The Preview uses Development Supabase values (`DEVELOPMENT_VITE_SUPABASE_URL`, `DEVELOPMENT_VITE_SUPABASE_PUBLISHABLE_KEY`, and `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY`) and the trusted `AI` binding with `AI_ENABLED=true`. The deploy workflow reads `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY` and requires `DEVELOPMENT_TURNSTILE_SECRET_KEY`, `DEVELOPMENT_TURNSTILE_SESSION_SECRET` and `DEVELOPMENT_MCP_OAUTH_PASSPHRASE` repository secrets. The session-signing secret and shared MCP passphrase must each contain at least 32 characters of high-entropy random data. It also requires the `DEVELOPMENT_OAUTH_KV_NAMESPACE_ID` repository variable pointing to a Development KV namespace; the trusted deployment workflow injects it as the `OAUTH_KV` Preview binding. Worker secrets are `TURNSTILE_SECRET_KEY`, `TURNSTILE_SESSION_SECRET` and `MCP_OAUTH_PASSPHRASE`. The OAuth KV namespace stores OAuth client registrations, grants and token records. Production requires its own Turnstile secrets; MCP remains Preview-only.

Every deployed Preview exposes Cloudflare's official Playwright MCP over Streamable HTTP at `/mcp` and legacy SSE at `/sse` (with `/sse/message`). Both transports are protected by Cloudflare's official `@cloudflare/workers-oauth-provider` library, with authorization-code + PKCE, CIMD/DCR discovery, token refresh and revocation. The shared passphrase is checked only in the browser authorization step and is never used as a bearer token. OAuth grants and tokens are stored in the Development KV namespace. The Worker uses the Preview-only `BROWSER` binding and `WorkspaceMCP` Durable Object; other requests continue through the standard application Worker. `/mcp/health` exposes only a minimal public readiness response.

The deployed UI smoke test verifies the generated project APIs and confirms that the Preview AI status endpoint reports availability without invoking inference. Local Playwright uses the standard application Worker and Production-style `AI_ENABLED=false`; the shared smoke test expects AI availability only when `E2E_BASE_URL` targets the deployed Preview. This keeps the local validation environment disabled while checking that the actual Preview enables the AI binding. CI verifies unauthenticated 401 challenges, protected-resource and authorization-server metadata, PKCE S256, CIMD support and the public health response. It does not submit the shared passphrase, establish an authenticated MCP session, invoke browser tools or verify the complete Browser Run lifecycle. Cloudflare owns Browser Run sessions, quotas and inactivity expiry. See [Browser execution direction](BROWSER_EXECUTION_DIRECTION.md) for the authoritative architecture, experiment history, diagnostic findings and pending lifecycle verification. [Playwright guidance](PLAYWRIGHT.md) covers local and hosted test execution.

## Developer flow

1. Open or update a PR and wait for a clean prospective merge commit.
2. Comment `/preview`; wait for build, deployment and smoke checks.
3. Verify the PR-specific URL using synthetic data. Treat MCP discovery separately from browser-operation verification.
4. Close the PR to trigger managed Preview cleanup.

Local Playwright uses the standard application Worker; deployed Preview uses the MCP-enabled Worker.
