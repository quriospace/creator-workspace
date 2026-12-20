# Preview browser MCP

## Architecture

The browser automation service is a standalone developer tool package at packages/tools/browser-mcp, not part of every application Worker and not a root workspace Worker. It uses Cloudflare's official @cloudflare/playwright-mcp package and Cloudflare Browser Run.

- Streamable HTTP: /mcp
- Legacy SSE: /sse and /sse/message
- Durable Object: WorkspaceMCP
- Browser Run binding: BROWSER
- OAuth KV binding: OAUTH_KV
- Public health endpoint: /mcp/health

The service is Preview-only. It has a dedicated per-PR Preview deployment workflow and a matching PR-close cleanup workflow. Each PR receives its own Worker name; deployment and cleanup share a per-PR concurrency group. It uses Development resources and has no Production deployment path. Consumer applications deploy independently through the package application workflows.

## Security

OAuth 2.1 authorization code flow with PKCE S256 is required. Authorization also requires Turnstile and the shared Development passphrase. The required mcp:access scope is enforced. OAuth state and tokens are stored in the Development KV namespace. The Browser Run binding is available only to the Preview Worker.

Use synthetic, disposable, non-sensitive browser content. Do not connect personal accounts or enter credentials. Never log request bodies, authorization headers, OAuth tokens, passphrases, Turnstile tokens or raw session IDs. Diagnostics may include Cloudflare Ray ID, method/path, duration, exception class and redacted message/stack. Session correlation uses truncated SHA-256 fingerprints.

## Deployment and verification

Use /deploy-browser-mcp-preview on an authorized PR after exact-commit must validation succeeds. The build job installs dependencies and bundles the Worker without Cloudflare credentials. The deployment job checks out trusted main configuration, stages the build artifact and receives Development credentials only for Wrangler secret publication and deployment.

The package tests cover OAuth scope enforcement, Turnstile verification and request routing. The smoke script checks OAuth challenges, metadata, PKCE/CIMD discovery and the health endpoint. These checks do not prove an authenticated end-to-end Browser Run session lifecycle. Verify authenticated tool discovery, a synthetic browser operation, session continuity and a fresh-session lifecycle manually in Development.
