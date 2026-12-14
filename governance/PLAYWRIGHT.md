# Browser verification and Playwright

Playwright is a workspace development and test tool, not an application capability. For browser-related changes, inspect existing behaviour, exercise the actual UI in an available browser, inspect console and network errors, fix issues, and repeat. Keep permanent tests for critical journeys and regressions rather than one-off checks.

## Available execution paths

- **Local:** use the workspace Playwright CLI and existing E2E suites. Local Preview builds use the standard application Worker.
- **Project Preview:** the selected-project Preview workflow deploys one project Worker and checks its health endpoint. It does not expose the legacy workspace Preview MCP/OAuth endpoint.

Use a browser integration that is actually available in the current environment. Do not assume a hosted `/mcp` endpoint exists or claim browser verification based only on a successful build or health check.

## Verification boundary

The project Preview smoke check confirms the selected project's health endpoint only. It does not establish browser rendering, user journeys, or session continuity. Report only behaviour that was actually observed.

Use synthetic, disposable, non-sensitive content only; do not connect personal accounts or enter credentials.
