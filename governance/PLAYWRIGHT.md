# Browser verification and Playwright

Playwright is a workspace development and test tool, not an application capability. For browser-related changes, inspect existing behaviour, exercise the actual UI in an available browser, inspect console and network errors, fix issues, and repeat. Keep permanent tests for critical journeys and regressions rather than one-off checks.

## Available execution paths

- **Local:** use the workspace Playwright CLI and existing E2E suites. Local Preview builds use the standard application Worker.
- **Hosted Preview:** every deployed PR Preview exposes Cloudflare's official [Playwright MCP package](https://github.com/cloudflare/browser-run/tree/main/packages/playwright-mcp-cloudflare) through:
  - Streamable HTTP: the Preview URL ending in `/mcp`.
  - Legacy SSE: the Preview URL ending in `/sse`, with companion route `/sse/message`.

Both transports use the same official MCP agent and tool definitions. Use the transport supported by the MCP client under test; the repository does not provide a second local MCP server.

## Verification boundary

The deployed smoke test initializes both transports and checks `tools/list` schemas. This confirms MCP discovery only; it does not establish browser access, session continuity, or a complete Browser Run lifecycle. Report only behaviour that was actually observed.

The hosted endpoint is anonymous. Use synthetic, disposable, non-sensitive content only; do not connect personal accounts or enter credentials. Cloudflare owns Browser Run sessions and quotas.

See [Browser execution direction](BROWSER_EXECUTION_DIRECTION.md) for the authoritative architecture, experiment history, diagnostic findings and remaining lifecycle verification.
