# Browser verification and Playwright

Playwright suites belong to the package that owns the application or service. Add a test:browser script and declare it in creatorWorkspaceValidation.groups.browser and groups.all. The browser validation variant runs only those declared suites; all runs mandatory and browser suites.

Use a deployed Preview or a package-owned local test server. Verify critical user journeys, responsive behavior, console/network errors and isolation. Prefer durable regression tests for important behavior rather than one-off scripts. Browser tests must use synthetic data and must not access Production or personal accounts.

The Cloudflare Playwright MCP developer service is a separate package under packages/tools/browser-mcp. It uses Browser Run in Development and is not a substitute for package-owned CI browser tests.
