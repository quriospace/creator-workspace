# Browser MCP developer service

## Ownership and architecture

Browser MCP is a standalone developer tool at `packages/tools/browser-mcp`. It is independently deployed and is not embedded in consumer application Workers. It uses Cloudflare's official `@cloudflare/playwright-mcp` agent and Cloudflare Browser Run.

- Streamable HTTP transport: `/mcp`; legacy SSE transport: `/sse` and `/sse/message`.
- Durable Object: `WorkspaceMCP`; Browser Run binding: `BROWSER`; OAuth KV binding: `OAUTH_KV`.
- Public health endpoint: `/mcp/health`.
- OAuth 2.1 authorization code flow with PKCE S256, required `mcp:access` scope, Turnstile and a Development passphrase.
- The package owns Worker routing, OAuth, request diagnostics, exact-domain policy, build, tests and cleanup scripts. GitHub workflows own authorization, revision selection, environment credentials and deployment.

## Domain restriction

Set the Development environment variable `BROWSER_MCP_ALLOWED_DOMAINS` to a comma-separated list of exact DNS hostnames, for example `staging.example.com,app.example.test`. Do not include a scheme, port, path, wildcard, IP address or single-label hostname.

The Worker passes the allowlist to the official Playwright MCP agent as `network.allowedOrigins`. Browser requests are blocked by default and continued only for configured hostnames. Service workers are blocked to prevent bypassing request interception. Missing or invalid values fail closed during config preparation and Worker initialization. Subdomains must be listed separately.

This is a browser egress restriction, not a general-purpose network firewall for other Cloudflare services or Worker-originated fetches. Keep Development resources and credentials isolated from Production.

## Deployment modes

1. **Shared Development service:** manually dispatch `.github/workflows/deploy-browser-mcp-development.yml` from `main` and explicitly confirm the deployment.
2. **PR Preview:** comment `/deploy-browser-mcp-preview` on an authorized same-repository PR targeting `main`. The workflow captures the exact PR HEAD/base/merge tuple and calls the shared executor.
3. **Shared executor:** `.github/workflows/run-deploy-browser-mcp.yml` installs the isolated package dependencies, tests and builds the exact source revision without Cloudflare credentials, uploads the bundle, checks out the trusted deployment revision, rechecks PR freshness for Preview, and deploys with the Development environment credentials.
4. **Cleanup:** `.github/workflows/cleanup-browser-mcp-preview.yml` removes the PR-specific Worker and OAuth KV namespace when the PR closes.

The shared Development service and each PR Preview use separate OAuth KV namespaces. Preview Worker names and namespaces are isolated by PR number. There is no Production deployment path. Both modes use the same Development environment and required domain allowlist.

## Security and data handling

Use synthetic, disposable, non-sensitive browser content only. Do not connect personal accounts or enter real credentials. Never log request bodies, authorization headers, OAuth tokens, passphrases, Turnstile tokens or raw session IDs. Diagnostics may include Cloudflare Ray ID, method/path, duration, exception class and redacted message/stack. Session correlation uses truncated SHA-256 fingerprints.

## Validation

Install the tool's isolated dependencies from the repository root:

```sh
npm install --prefix packages/tools/browser-mcp --no-audit --no-fund
npm test --prefix packages/tools/browser-mcp
npm run build --prefix packages/tools/browser-mcp
```

Package tests cover OAuth scope enforcement, Turnstile verification, request routing, domain policy and deployment configuration. The deployment workflow runs the same package tests and build on the exact source revision before credentials are available. The smoke script checks OAuth challenges, metadata, PKCE/CIMD discovery and the health endpoint; it does not prove an authenticated end-to-end Browser Run session lifecycle.

Verify authenticated tool discovery, an allowed synthetic browser operation, rejection of a disallowed hostname, session continuity and a fresh-session lifecycle manually in Development. Browser MCP is a developer tool, not a replacement for application-owned Playwright CI suites.
