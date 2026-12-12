# Browser verification and Playwright

Playwright is a workspace development and test tool, not an application capability. For browser-based changes, inspect existing behaviour, run the app, exercise the actual UI, inspect console/network errors, fix issues and repeat. Prefer an available connected Playwright MCP; use the Playwright CLI or another available browser tool as fallback.

The optional `.mcp.json.example` starts the local Playwright MCP server for clients that support project-local stdio configuration; copy it to `.mcp.json` only when you want that local connection. It is independent of the optional Cloudflare Playwright MCP endpoint in the PR Preview Worker. The hosted endpoint is disabled by default and is enabled only for a supervised experiment by setting the repository variable `PREVIEW_BROWSER_MCP_ENABLED=true`.

A sample MCP config does not prove browser access is connected. Keep permanent tests for critical/repeated journeys and regressions, not every one-off change. Report what was actually observed.
