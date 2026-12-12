# Browser verification and Playwright

Playwright is a workspace development and test tool, not an application capability. For browser-based changes, inspect existing behaviour, use the hosted Preview MCP endpoint through ChatGPT when available, exercise the actual UI, inspect console/network errors, fix issues and repeat. Use the Playwright CLI or another available browser tool as fallback.

The Preview exposes the official Cloudflare Playwright MCP through two transports:

- **Workbench / Streamable HTTP:** connect to the Preview URL ending in `/mcp`.
- **Cloudflare Playground / legacy SSE:** connect to the Preview URL ending in `/sse`. The companion message route is `/sse/message`.

Both routes use the same `@cloudflare/playwright-mcp` agent and expose the same Playwright tools. Cloudflare's package README documents `/sse` for Playground; do not substitute `/mcp` when following that Playground setup.

The deployed Preview smoke test initializes both transports and calls `tools/list`, checking that each advertised tool has an object input schema. It does not invoke browser tools or prove that a Browser Run operation succeeds.

The template does not ship a project-local `.mcp.json.example`: the primary integration is ChatGPT connecting to the hosted Preview endpoint, not a local stdio runner. Developers may still launch a local Playwright MCP manually when a separate local-client workflow genuinely requires it.

A local command or hosted endpoint does not prove browser access is connected. Keep permanent tests for critical/repeated journeys and regressions, not every one-off change. Report what was actually observed.
