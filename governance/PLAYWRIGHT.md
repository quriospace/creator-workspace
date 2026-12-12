# Browser verification and Playwright

Playwright is a workspace development and test tool, not an application capability. For browser-based changes, inspect existing behaviour, use the hosted Preview MCP endpoint through ChatGPT when available, exercise the actual UI, inspect console/network errors, fix issues and repeat. Use the Playwright CLI or another available browser tool as fallback.

The template does not ship a project-local `.mcp.json.example`: the primary integration is ChatGPT connecting to the hosted Preview endpoint at `/mcp`, not a local stdio runner. Developers may still launch a local Playwright MCP manually when a separate local-client workflow genuinely requires it.

A local command or hosted endpoint does not prove browser access is connected. Keep permanent tests for critical/repeated journeys and regressions, not every one-off change. Report what was actually observed.
