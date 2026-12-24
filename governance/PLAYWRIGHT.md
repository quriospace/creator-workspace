# Browser verification and Playwright

Browser-level tests belong to the application package that owns the user journey. Keep Playwright dependencies, configuration, fixtures and test files inside that application package; do not introduce a repository-wide browser test harness.

Use a package-owned local test server for deterministic regression tests and the application's Preview deployment for deployed behavior. Verify critical user journeys, responsive behavior, console/network errors and application isolation. Use synthetic data and disposable accounts only. Never access Production or personal accounts from automated browser tests.

Keep test assertions in the application package. The platform CLI invokes the application's declared test and live-test operations; platform packages do not own application-specific UI assertions.

The Cloudflare Playwright MCP developer service is a separate package under `packages/tools/browser-mcp`. It uses Browser Run in the Development environment and is not a substitute for package-owned CI browser tests. See [Browser MCP service direction](BROWSER_EXECUTION_DIRECTION.md) for its authorization, domain restrictions and deployment lifecycle.

Browser MCP remains a standalone developer tool. Deploy it through `cw tools deploy --tool browser-mcp --profile preview` using the generic command workflow; do not add Browser MCP-specific deployment workflows or use it as a replacement for application-owned Playwright suites. See [Browser MCP developer service](BROWSER_EXECUTION_DIRECTION.md).
