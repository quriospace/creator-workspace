# Browser MCP developer service

## Ownership and command interface

Browser MCP is a standalone developer tool at `packages/tools/browser-mcp`, not a contract-v2 application. Its `creatorWorkspaceTool` manifest registers the `browser-mcp` ID, supported profiles, preparation scripts, deployment/verification scripts, dependency setup and explicit PR cleanup script.

Use the standard platform CLI and the single generic GitHub command workflow:

```sh
cw tools list
cw tools deploy --tool browser-mcp
cw tools deploy --tool browser-mcp --profile preview
cw tools deploy --tool browser-mcp --profile production
cw tools cleanup --tool browser-mcp --pull-request 42
```

The tool registry resolves the package. Platform orchestration runs declared scripts through the shared command runner, captures lifecycle events/results and isolates child-process environments. The tool package owns Worker implementation, OAuth, domain policy, Cloudflare resource provisioning, Wrangler configuration, build, smoke verification and cleanup. GitHub Actions selects a revision and GitHub Environment; it does not implement a second Browser MCP deployment pipeline.

## Revision, environment and target selection

The generic workflow contract applies without Browser MCP-specific triggers:

- **PR comment:** checks out the latest PR head SHA, supplies `CW_PULL_REQUEST_NUMBER`, and uses the Development GitHub Environment. Browser MCP deploys an isolated PR Worker and OAuth KV namespace.
- **Manual dispatch from a non-main branch:** checks out that branch's exact dispatched revision and uses Development. With no PR number, Browser MCP updates the shared Development Worker and OAuth KV namespace.
- **Manual dispatch from `main`:** checks out the dispatched main revision and uses Production. Browser MCP updates a separate Production Worker and OAuth KV namespace.

The `CW_EXECUTION_PROFILE` selected by the generic workflow is the default tool deployment profile. An explicit `--profile` must match the selected environment. The package rejects PR-scoped deployments under Production. Cleanup is an explicit `cw tools cleanup --tool browser-mcp --pull-request <number>` command; there is no `pull_request.closed` trigger, trusted-base checkout or automatic cleanup path.

## Browser network boundary

Configure `BROWSER_MCP_ALLOWED_DOMAINS` separately in the Development and Production GitHub Environments as a comma-separated list of exact DNS hostnames, for example `staging.example.com,app.example.test`. Do not include a scheme, port, path, wildcard, IP address or single-label hostname.

The Worker passes the allowlist to the official Playwright MCP agent as `network.allowedOrigins`. Browser requests are blocked by default and continued only for configured hostnames. Service workers are blocked to prevent bypassing request interception. Missing or invalid values fail closed during Worker initialization. Subdomains must be listed separately.

This is a browser egress restriction, not a general-purpose network firewall for other Cloudflare services or Worker-originated fetches. Keep Development and Production resources and credentials isolated.

## Authentication and data handling

The service uses Cloudflare's official `@cloudflare/playwright-mcp` agent and Browser Run, the `WorkspaceMCP` Durable Object, Streamable HTTP at `/mcp`, and legacy SSE at `/sse` and `/sse/message`.

OAuth uses authorization code flow with PKCE S256, required `mcp:access` scope, client metadata discovery, Turnstile and an environment-specific OAuth passphrase. The service stores OAuth state in a dedicated KV namespace per PR/shared Development/Production Worker. Session diagnostics log request metadata and truncated SHA-256 session fingerprints; they never log raw session IDs, request bodies, authorization headers, OAuth tokens, passphrases or Turnstile tokens.

Configure these identically named values independently in both GitHub Environments:

- `CLOUDFLARE_API_TOKEN` (secret) and `CLOUDFLARE_ACCOUNT_ID` (variable).
- `BROWSER_MCP_ALLOWED_DOMAINS` (variable).
- `BROWSER_MCP_TURNSTILE_SITE_KEY` (variable).
- `BROWSER_MCP_TURNSTILE_SECRET_KEY` (secret).
- `BROWSER_MCP_OAUTH_PASSPHRASE` (secret, at least 32 characters).

The generic workflow passes these values to the CLI execution step. Platform orchestration forwards them only to the package-declared deploy/cleanup environment allowlists, never to tests or builds.

Use synthetic, disposable, non-sensitive browser content only. Do not connect personal accounts or enter real credentials.

## Package checks and smoke verification

The package declares an isolated dependency setup script. The platform package validator invokes it before the Browser MCP package's required test/build checks; the tool deploy command invokes the same setup before preparation. The generic GitHub command workflow does not install Browser MCP dependencies through a special workflow step.

The post-deployment smoke check verifies OAuth challenges, protected-resource and authorization-server metadata, PKCE S256, CIMD discovery, Streamable HTTP/SSE protection and the public health endpoint. It does not prove an authenticated end-to-end Browser Run session lifecycle.

Verify authenticated tool discovery, an allowed synthetic browser operation, rejection of a disallowed hostname, session continuity and a fresh-session lifecycle manually in Development. Browser MCP is a developer tool, not a replacement for application-owned Playwright CI suites.
