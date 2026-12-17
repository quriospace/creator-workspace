# Browser verification and Playwright

Playwright is a workspace development and test tool, not an application capability. For browser-related changes, inspect existing behaviour, exercise the actual UI in an available browser, inspect console and network errors, fix issues, and repeat. Keep permanent tests for critical journeys and regressions rather than one-off checks.

## Available execution paths

- **Local standalone application:** install Idea Garden's package dependencies with `npm install --prefix projects/idea-garden`. Playwright starts the application's Vite development server directly. The isolation test mocks Supabase HTTP and the Learning Assistant status endpoint; it verifies browser UI/session isolation, not the Cloudflare Worker or live Supabase RLS.
- **Hosted legacy Preview:** existing shared-Worker PR Previews expose Cloudflare's official [Playwright MCP package](https://github.com/cloudflare/browser-run/tree/main/packages/playwright-mcp-cloudflare) through:
  - Streamable HTTP: the Preview URL ending in `/mcp`.
  - Legacy SSE: the Preview URL ending in `/sse`, with companion route `/sse/message`.

Both transports use the same official MCP agent and tool definitions. Use the transport supported by the MCP client under test; the repository does not provide a second local MCP server.

The standalone Idea Garden deployment introduced by the platform lifecycle is not a Preview deployment and does not expose the legacy shared-Worker MCP endpoint. Its temporary `/deploy-idea-garden` workflow performs a platform-owned build/deploy and a basic live HTTP/API-auth-boundary check.

## Verification boundary

The deployed legacy Preview smoke test initializes both MCP transports and checks `tools/list` schemas. This confirms MCP discovery only; it does not establish browser access, session continuity, or a complete Browser Run lifecycle. Report only behaviour that was actually observed.

The hosted endpoint is anonymous. Use synthetic, disposable, non-sensitive content only; do not connect personal accounts or enter credentials. Cloudflare owns Browser Run sessions and quotas.

See [Browser execution direction](BROWSER_EXECUTION_DIRECTION.md) for the authoritative legacy Browser Run architecture, experiment history, diagnostic findings and remaining lifecycle verification.
