# Playwright browser capability

Playwright is a first-class workspace capability, not only a CI test runner.

## Repeatable tests
- Install root dependencies and Chromium once.
- Run `npm run test:e2e` for shared workspace tests.
- Use `E2E_BASE_URL=https://your-preview-url npm run test:e2e` for a confirmed Worker preview.
- Keep app-specific tests under `tests/e2e/`. Tests that need a live backend must use synthetic accounts and be explicitly gated.

## Interactive browser access
AI sessions that support local stdio MCP servers can connect to the Playwright MCP server using `.mcp.json.example`. A sample config does not automatically grant ChatGPT browser access. Verify the server is actually connected.

When connected, an agent can open local/preview sites, inspect UI/accessibility, console and network errors, reproduce bugs, interact with controls and capture screenshots. Use MCP for interactive debugging and the Playwright test runner for repeatable regression checks.

## Session rules
1. Prefer a branch preview over production for unfinished changes.
2. Use invented accounts and data only.
3. Never claim a test passed unless output or browser results were observed.
4. Save useful traces/screenshots as CI artifacts, not committed files by default.
