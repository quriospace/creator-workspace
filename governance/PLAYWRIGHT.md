# Playwright browser capability

Playwright is a first-class workspace capability, not only a CI test runner.

## Browser testing

Install the root dependencies and Chromium once:

```bash
npm install
npx playwright install chromium
npm run test:e2e
```

Run against a hosted Worker or branch preview:

```bash
E2E_BASE_URL=https://your-preview-url npm run test:e2e
```

The default tests cover the portfolio shell, accessible navigation, portfolio data loading and uncaught browser errors. Add project-specific tests under `tests/e2e/` or beside a project and wire them into the shared runner.

## Interactive browser access for AI sessions

AI coding sessions that support local stdio MCP servers can connect to the Playwright MCP server:

```bash
npx -y @playwright/mcp@latest --headless
```

A sample client configuration is in `.mcp.json.example`. A client must explicitly register/connect to that server; adding this repository file does not grant ChatGPT or another AI product browser permissions by itself.

When connected, an agent can use the browser to:
- Open local builds, Worker production URLs and Cloudflare branch previews.
- Inspect rendered UI, accessibility tree, console errors and network failures.
- Reproduce a bug, interact with controls and capture screenshots.
- Verify a code change in the browser after editing source files.

Use the Playwright MCP browser for interactive debugging, and the Playwright test runner for repeatable regression checks. A browser session does not edit source files by itself: the agent still changes code through the repository workflow and validates the result.

## Session rules

1. Inspect the active branch and current deployment before testing.
2. Prefer a branch preview over production for unfinished changes.
3. Use invented accounts and data in tests. Do not enter real personal information.
4. Never claim a browser test passed unless the test output or browser result was observed.
5. Save screenshots/traces as CI artifacts when useful; do not commit them unless explicitly needed.
