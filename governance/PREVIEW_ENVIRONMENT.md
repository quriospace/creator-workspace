# PR Preview environment

A `/preview` request builds the prospective merge commit, includes every registered project and pinned capability, deploys an isolated Worker with trusted default-branch configuration, and runs deployed UI smoke tests. Production is independently configured and is not deployed by this workflow.

## Configuration and isolation

- Each PR receives an isolated Worker Preview named `pr-<number>`.
- PR source is built without Cloudflare credentials; the deploy job checks out trusted configuration.
- Use Development Supabase public build values and separately provisioned Preview resources only. Never reuse Production credentials or resources.
- `wrangler.preview.jsonc` owns Preview bindings and variables; `wrangler.jsonc` remains the Production configuration.
- Project UI pages and project APIs are protected by the shared Turnstile gate by default. The Preview Worker requires `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET` and `TURNSTILE_SESSION_SECRET`; the latter two are Worker secrets. Missing configuration fails closed. MCP remains separate and is not authenticated by the project UI cookie. Use synthetic, disposable, non-sensitive content only.

## Integrations

The Preview uses Development Supabase values (`DEVELOPMENT_VITE_SUPABASE_URL`, `DEVELOPMENT_VITE_SUPABASE_PUBLISHABLE_KEY`, and `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY`) and the trusted `AI` binding with `AI_ENABLED=true`. The deploy workflow reads `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY` and requires `DEVELOPMENT_TURNSTILE_SECRET` plus `DEVELOPMENT_TURNSTILE_SESSION_SECRET` repository secrets. The session-signing secret must contain at least 32 characters of high-entropy random data. Production requires its own `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET` and `TURNSTILE_SESSION_SECRET` Worker secrets.

Every deployed Preview exposes Cloudflare's official Playwright MCP over Streamable HTTP at `/mcp` and legacy SSE at `/sse` (with `/sse/message`). It uses the Preview-only `BROWSER` binding and `WorkspaceMCP` Durable Object; other requests continue through the standard application Worker.

The deployed UI smoke test verifies the generated project APIs and confirms that the Preview AI status endpoint reports availability without invoking inference. Local Playwright uses the standard application Worker and Production-style `AI_ENABLED=false`; the shared smoke test expects AI availability only when `E2E_BASE_URL` targets the deployed Preview. This keeps the local validation environment disabled while checking that the actual Preview enables the AI binding. CI also verifies MCP initialization and tool schemas, not browser operations or the complete Browser Run lifecycle. Cloudflare owns Browser Run sessions, quotas and inactivity expiry. See [Browser execution direction](BROWSER_EXECUTION_DIRECTION.md) for the authoritative architecture, experiment history, diagnostic findings and pending lifecycle verification. [Playwright guidance](PLAYWRIGHT.md) covers local and hosted test execution.

## Developer flow

1. Open or update a PR and wait for a clean prospective merge commit.
2. Comment `/preview`; wait for build, deployment and smoke checks.
3. Verify the PR-specific URL using synthetic data. Treat MCP discovery separately from browser-operation verification.
4. Close the PR to trigger managed Preview cleanup.

Local Playwright uses the standard application Worker; deployed Preview uses the MCP-enabled Worker.
