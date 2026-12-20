# Browser MCP developer service

## Architecture

Browser MCP is a standalone developer tool package at `packages/tools/browser-mcp`. It is not embedded in consumer application Workers and does not require an application name. It uses Cloudflare's official `@cloudflare/playwright-mcp` agent and Cloudflare Browser Run.

- Streamable HTTP: `/mcp`
- Legacy SSE: `/sse` and `/sse/message`
- Durable Object: `WorkspaceMCP`
- Browser Run binding: `BROWSER`
- OAuth KV binding: `OAUTH_KV`
- Public health endpoint: `/mcp/health`

There are two Development deployment modes:

1. **Shared service:** `.github/workflows/deploy-browser-mcp-development.yml` is the manual `main` entry point. It fixes the Development profile and source revision, and requires explicit confirmation.
2. **PR Preview:** `.github/workflows/deploy-browser-mcp-preview.yml` handles `/deploy-browser-mcp-preview` comments. It authorizes the exact PR HEAD/base/merge tuple and required checks before calling the shared executor with the merge revision and trusted `main` deployment revision.
3. **Shared executor:** `.github/workflows/run-deploy-browser-mcp.yml` owns package dependency installation, tests, bundle build, artifact transfer, trusted deployment configuration, Development credentials and deployment. The source revision is built in a credential-free job; the deployment job checks out the separately supplied trusted revision. The close workflow deletes PR resources.

The shared service has a persistent OAuth KV namespace. Each PR Preview has its own OAuth KV namespace and Worker. Both use the same Development GitHub Environment, Browser Run binding, Turnstile configuration, passphrase and mandatory domain allowlist. Neither is a Production deployment. Consumer applications continue to deploy independently.

## Domain restriction

Set the Development environment variable `BROWSER_MCP_ALLOWED_DOMAINS` to a comma-separated list of exact DNS hostnames (no scheme, port, path, wildcard, IP address or single-label hostname). For example: `staging.example.com,app.example.test`.

The Worker passes this list to the official Playwright MCP agent as `network.allowedOrigins`. Playwright installs request interception that blocks all browser requests by default and continues requests only for configured hostnames. Service workers are blocked so they cannot bypass that interception. The same Development environment variable is injected into both deployment modes; neither workflow accepts a per-PR or per-run override. Missing or invalid values fail closed during config preparation and Worker initialization. The allowlist is exact-host based: subdomains must be listed separately.

This is a browser egress restriction, not a general-purpose network firewall for other Cloudflare services or Worker-originated fetches. Keep the Development Cloudflare account/token and all reachable services isolated from Production.

## Security

OAuth 2.1 authorization code flow with PKCE S256 is required. Authorization additionally requires Turnstile and the Development passphrase. The required `mcp:access` scope is enforced. OAuth state and tokens are stored in the selected Development KV namespace.

Use synthetic, disposable, non-sensitive browser content. Do not connect personal accounts or enter credentials. Never log request bodies, authorization headers, OAuth tokens, passphrases, Turnstile tokens or raw session IDs. Diagnostics may include Cloudflare Ray ID, method/path, duration, exception class and redacted message/stack. Session correlation uses truncated SHA-256 fingerprints.

## Deployment and verification

For the shared service, dispatch **Deploy browser MCP development** from `main` and set `confirm_development` to true. The entry point calls the shared executor, which tests and builds the `main` package without credentials, then checks out trusted `main` deployment configuration and deploys the stable Worker using the protected Development environment.

For a package change, comment `/deploy-browser-mcp-preview` on an authorized same-repository PR targeting `main`. The entry point requires successful exact-HEAD `PR validation` and `package-contracts`, then passes the exact PR merge revision and trusted `main` deployment revision to the shared executor. The executor builds without credentials, rechecks PR freshness and validation before deployment, and deploys with trusted configuration. The per-PR Worker and OAuth namespace are removed when the PR closes.

Package tests cover OAuth scope enforcement, Turnstile verification, request routing, domain policy and deployment configuration. The smoke script checks OAuth challenges, metadata, PKCE/CIMD discovery and the health endpoint; these checks do not prove an authenticated end-to-end Browser Run session lifecycle. Verify authenticated tool discovery, an allowed synthetic browser operation, rejection of a disallowed hostname, session continuity and a fresh-session lifecycle manually in Development.
