# Browser MCP developer tool

This package owns a standalone Cloudflare Playwright MCP Worker, independent of consumer application Workers. It uses Cloudflare's official Playwright MCP agent, Browser Run, the `WorkspaceMCP` Durable Object, OAuth 2.1 with PKCE S256, Turnstile and a Development passphrase.

## Deployment modes

- **Shared Development service:** manually dispatch **Deploy browser MCP development** from `main` and confirm the Development deployment. This updates the stable general-purpose MCP endpoint. It does not require an application name or PR.
- **PR Preview service:** comment `/deploy-browser-mcp-preview` on an authorized same-repository PR targeting `main`. The workflow builds the exact PR merge revision without credentials, then deploys it with trusted `main` configuration to a Worker and OAuth KV namespace dedicated to that PR. Closing the PR removes those resources.

Both paths use the same `Development` GitHub Environment and the same required `BROWSER_MCP_ALLOWED_DOMAINS` environment variable. Configure it as a comma-separated list of exact DNS hostnames, for example `staging.example.com,app.example.test`. Do not include a scheme, port, path, wildcard, IP address or single-label hostname. The allowlist is enforced by Playwright's network `allowedOrigins` interception for every browser request; service workers are blocked so they cannot bypass request routing. An empty or invalid allowlist prevents deployment and Worker startup. Only the configured exact hostnames are reachable; add each required test host explicitly.

The Development and Preview entry points both call `.github/workflows/run-deploy-browser-mcp.yml`. The shared executor builds and tests the supplied source revision without Cloudflare credentials, then checks out the separately supplied trusted deployment revision for configuration and deployment. Only its deployment job receives Development credentials. Preview authorization and exact-revision checks remain in the Preview entry point and are rechecked immediately before deployment. The shared Worker and PR Workers use separate OAuth KV namespaces; PR resources are removed on PR close. No Production deployment path exists.

For local package checks, install this isolated tool's dependencies with `npm install --prefix packages/tools/browser-mcp --no-audit --no-fund`, then run `npm test --prefix packages/tools/browser-mcp` and `npm run build --prefix packages/tools/browser-mcp`.

Use synthetic, disposable, non-sensitive browser content only. Do not connect personal accounts or enter real credentials. Browser MCP is a developer tool, not a replacement for application-owned Playwright CI suites.
