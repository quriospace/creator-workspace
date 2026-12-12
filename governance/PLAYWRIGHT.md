# Browser verification and Playwright

Playwright is a workspace development and test tool, not an application capability. For browser-based changes, inspect existing behaviour, use the hosted Preview MCP endpoint through ChatGPT/Workbench when available, exercise the actual UI, inspect console/network errors, fix issues and repeat. Use the Playwright CLI or another available browser tool as fallback.

The Preview uses Cloudflare's official [`@cloudflare/playwright-mcp` package](https://github.com/cloudflare/browser-run/tree/main/packages/playwright-mcp-cloudflare). The npm package name is `@cloudflare/playwright-mcp`; its source lives in `cloudflare/browser-run/packages/playwright-mcp-cloudflare`.

The hosted Preview exposes:
- **Streamable HTTP:** the Preview URL ending in `/mcp`.
- **Legacy SSE:** the Preview URL ending in `/sse`, with companion message route `/sse/message`.

Both routes use the same official Playwright MCP agent and tool definitions. Use the transport supported by the remote MCP client being tested; do not configure a second local MCP server as the normal workspace integration.

The repository no longer includes a project-local `.mcp.json.example` or the retired standalone `tools/remote-playwright-mcp` implementation. Local Playwright CLI tests remain available; the remote Browser Run integration is provided by the deployed Preview Worker.

The deployed Preview smoke test initializes both transports and calls `tools/list`, checking that each advertised tool has an object input schema. Separately, supervised verification after handler instrumentation completed `browser_tab_list` and a synthetic `browser_navigate`; a subsequent tab-list attempt returned provider HTTP 429. The Preview Worker logs MCP handler 5xx responses and thrown exceptions with bounded diagnostics so failures can be correlated by Cloudflare Ray ID without logging successful browser content. A full same-session/fresh-session lifecycle is still unverified; see `governance/BROWSER_EXECUTION_DIRECTION.md` for the observed sequence and diagnostic requirements.

A local command or hosted endpoint does not prove browser access is connected. Keep permanent tests for critical/repeated journeys and regressions, not every one-off change. Report what was actually observed.
