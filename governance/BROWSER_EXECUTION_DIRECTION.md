# Browser MCP developer service

## Ownership and command interface

Browser MCP is a standalone developer tool at `packages/tools/browser-mcp`, not a contract-v2 application. Its `creatorWorkspaceTool` manifest registers the `browser-mcp` ID, supported deployment profiles, preparation scripts, deployment/verification scripts and isolated dependency setup.

Use the standard platform CLI and the single generic GitHub command workflow:

```sh
cw tools list
cw tools deploy --tool browser-mcp
cw tools deploy --tool browser-mcp --profile preview
cw tools deploy --tool browser-mcp --profile production
```

The tool registry resolves the package. Platform orchestration runs its declared scripts through the shared command runner, captures lifecycle events/results and isolates child-process environments. The tool package owns Worker implementation, OAuth, domain policy, Cloudflare resource provisioning, Wrangler configuration, build and smoke verification. GitHub Actions selects a revision and GitHub Environment; it does not implement a second Browser MCP deployment pipeline.

## Two persistent deployment targets

There are exactly two persistent Worker/KV pairs:

| Invocation | Profile | Worker | Credentials |
| --- | --- | --- | --- |
| PR comment on the latest PR head | Preview | `browser-mcp` | Development |
| Manual dispatch from a non-main branch | Preview | `browser-mcp` | Development |
| Manual dispatch from `main` | Production | `browser-mcp-production` | Production |

PR comments and non-main dispatches share the Preview Worker and OAuth KV namespace. A PR comment checks out the exact latest PR head SHA, but the PR number does not affect resource naming or deployment selection. A main dispatch uses the exact dispatched main revision and the separate Production resources.

The generic workflow selects `CW_EXECUTION_PROFILE` from the GitHub Environment. An explicit `--profile` must match it. There are no per-PR Workers or KV namespaces and no PR-specific cleanup command or lifecycle.

## Browser network boundary

Configure the existing `BROWSER_MCP_ALLOWED_DOMAINS` GitHub variable separately in the Development and Production Environments as a comma-separated list of exact DNS hostnames, for example `staging.example.com,app.example.test`. Do not include a scheme, port, path, wildcard, IP address or single-label hostname.

The Worker passes the allowlist to the official Playwright MCP agent as `network.allowedOrigins`. Browser requests are blocked by default and continued only for configured hostnames. Service workers are blocked to prevent bypassing request interception. Missing or invalid values fail closed during Worker initialization. Subdomains must be listed separately.

This is a browser egress restriction, not a general-purpose network firewall for other Cloudflare services or Worker-originated fetches.

## Authentication and data handling

The service uses Cloudflare's official `@cloudflare/playwright-mcp` agent and Browser Run, the `WorkspaceMCP` Durable Object, Streamable HTTP at `/mcp`, and legacy SSE at `/sse` and `/sse/message`.

OAuth uses authorization code flow with PKCE S256, required `mcp:access` scope, client metadata discovery, Turnstile and the existing `MCP_OAUTH_PASSPHRASE`. OAuth state is stored in one dedicated KV namespace per persistent deployment target (Preview and Production). Session diagnostics log request metadata and truncated SHA-256 session fingerprints; they never log raw session IDs, request bodies, authorization headers, OAuth tokens, passphrases or Turnstile tokens.

Configure these existing settings independently in both GitHub Environments:

- `CLOUDFLARE_API_TOKEN` (secret) and `CLOUDFLARE_ACCOUNT_ID` (variable).
- `MCP_ALLOWED_DOMAINS` (package environment variable, mapped from GitHub `BROWSER_MCP_ALLOWED_DOMAINS`).
- `MCP_TURNSTILE_SITE_KEY` (package environment variable mapped from GitHub `TURNSTILE_SITE_KEY`) and `MCP_TURNSTILE_SECRET_KEY` (package environment secret mapped from GitHub `TURNSTILE_SECRET_KEY`).
- `MCP_OAUTH_PASSPHRASE` (secret, at least 32 characters).

The generic workflow maps `MCP_TURNSTILE_SITE_KEY` from `TURNSTILE_SITE_KEY` and `MCP_TURNSTILE_SECRET_KEY` from `TURNSTILE_SECRET_KEY`, following the same package-scoped alias pattern as `APP_CONFIG_*`. `MCP_OAUTH_PASSPHRASE` reuses the existing same-named secret. The package environment uses `MCP_ALLOWED_DOMAINS` for the browser hostname allowlist; the existing GitHub variable remains `BROWSER_MCP_ALLOWED_DOMAINS`. All package-facing MCP settings use the `MCP_` prefix. Platform orchestration forwards the package-declared values only to the deploy subprocess, never to tests or builds.

Use synthetic, disposable, non-sensitive browser content only. Do not connect personal accounts or enter real credentials.

## Package checks and smoke verification

The package declares an isolated dependency setup script. The platform package validator invokes it before Browser MCP's required test/build checks; the tool deploy command invokes the same setup before preparation. The generic GitHub command workflow does not install Browser MCP dependencies through a special workflow step.

The post-deployment smoke check verifies OAuth challenges, protected-resource and authorization-server metadata, PKCE S256, CIMD discovery, Streamable HTTP/SSE protection and the public health endpoint. It does not prove an authenticated end-to-end Browser Run session lifecycle.

Verify authenticated tool discovery, an allowed synthetic browser operation, rejection of a disallowed hostname, session continuity and a fresh-session lifecycle manually in Development. Browser MCP is a developer tool, not a replacement for application-owned Playwright CI suites.
