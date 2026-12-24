# Browser MCP developer service

## Ownership and command interface

Browser MCP is a standalone developer tool at `packages/tools/browser-mcp`, not a contract-v2 application. Its `creatorWorkspaceTool` manifest registers the `browser-mcp` ID, supported profile, preparation scripts, deployment/verification scripts, dependency setup and PR cleanup script.

Use the standard platform CLI and the single GitHub command workflow:

```sh
cw tools list
cw tools deploy --tool browser-mcp --profile preview
cw tools cleanup --tool browser-mcp --pull-request 42
```

The tool registry resolves the package. Platform orchestration runs the declared scripts through the shared command runner, captures lifecycle events/results and isolates child-process environments. The tool package owns Worker implementation, OAuth, domain policy, Cloudflare resource provisioning, Wrangler configuration, build, smoke verification and cleanup. GitHub Actions does not implement a second Browser MCP deployment pipeline.

## Deployment target selection

The `preview` profile is the only supported profile. Production is rejected.

- **PR Preview:** a `cw tools deploy --tool browser-mcp --profile preview` PR comment runs in the Development GitHub Environment. The command adapter supplies `CW_PULL_REQUEST_NUMBER`; the package deploys a Worker named `creator-workspace-browser-mcp-pr-<number>` and a dedicated OAuth KV namespace.
- **Shared Development:** dispatch the same `cw tools deploy` command from a non-main branch. The Development environment is selected and no PR number is supplied, so the package updates the shared `creator-workspace-browser-mcp` Worker and its persistent OAuth KV namespace.
- **Cleanup:** when a same-repository PR targeting `main` closes, the generic `.github/workflows/cw-command.yml` checks out the trusted base SHA and invokes `cw tools cleanup --tool browser-mcp --pull-request <number>`. Cleanup is idempotent and deletes only that PR's Worker and OAuth KV namespace.

A dispatch from `main` selects Production; Browser MCP rejects that profile and has no Production deployment path. Do not add a Browser MCP-specific workflow.

## Browser network boundary

Set the Development GitHub Environment variable `BROWSER_MCP_ALLOWED_DOMAINS` to a comma-separated list of exact DNS hostnames, for example `staging.example.com,app.example.test`. Do not include a scheme, port, path, wildcard, IP address or single-label hostname.

The Worker passes the allowlist to the official Playwright MCP agent as `network.allowedOrigins`. Browser requests are blocked by default and continued only for configured hostnames. Service workers are blocked to prevent bypassing request interception. Missing or invalid values fail closed during Worker initialization. Subdomains must be listed separately.

This is a browser egress restriction, not a general-purpose network firewall for other Cloudflare services or Worker-originated fetches. Keep Development resources and credentials isolated from Production.

## Authentication and data handling

The service uses Cloudflare's official `@cloudflare/playwright-mcp` agent and Browser Run, the `WorkspaceMCP` Durable Object, Streamable HTTP at `/mcp`, and legacy SSE at `/sse` and `/sse/message`.

OAuth uses authorization code flow with PKCE S256, required `mcp:access` scope, client metadata discovery, Turnstile and a Development passphrase. The service stores OAuth state in a dedicated KV namespace per shared/PR Worker. Session diagnostics log request metadata and truncated SHA-256 session fingerprints; they never log raw session IDs, request bodies, authorization headers, OAuth tokens, passphrases or Turnstile tokens.

Configure these Development environment values:
- `CLOUDFLARE_API_TOKEN` (secret) and `CLOUDFLARE_ACCOUNT_ID` (variable).
- `BROWSER_MCP_ALLOWED_DOMAINS` (variable).
- `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY` (variable).
- `DEVELOPMENT_TURNSTILE_SECRET_KEY` (secret).
- `DEVELOPMENT_MCP_OAUTH_PASSPHRASE` (secret, at least 32 characters).

The generic command workflow maps the last three values into the tool's package-level environment names. They are passed only to the deployment/cleanup subprocess allowlists, never to tests or builds.

Use synthetic, disposable, non-sensitive browser content only. Do not connect personal accounts or enter real credentials.

## Package checks and smoke verification

The package declares an isolated dependency setup script. The platform package validator invokes it before the Browser MCP package's required test/build checks; the tool deploy command invokes the same setup before preparation. The generic GitHub command workflow does not install Browser MCP dependencies through a special workflow step.

The post-deployment smoke check verifies OAuth challenges, protected-resource and authorization-server metadata, PKCE S256, CIMD discovery, Streamable HTTP/SSE protection and the public health endpoint. It does not prove an authenticated end-to-end Browser Run session lifecycle.

Verify authenticated tool discovery, an allowed synthetic browser operation, rejection of a disallowed hostname, session continuity and a fresh-session lifecycle manually in Development. Browser MCP is a developer tool, not a replacement for application-owned Playwright CI suites.
