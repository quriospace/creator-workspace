# Legacy workspace Preview browser MCP

## Decisions

- The legacy workspace Preview MCP implementation is retained for local build compatibility only. The selected-project Preview workflow does not deploy it; no hosted `/mcp` endpoint is promised.
- The official package owns MCP tool definitions and browser operations. The workspace exposes it without implementing a parallel browser/session-management layer.
- Streamable HTTP is exposed at `/mcp`; legacy SSE is exposed at `/sse` and `/sse/message`. Both transports use the same official agent and `WorkspaceMCP` Durable Object.
- The integration is not part of independent project Preview or Production deployments.
- Use synthetic, disposable, non-sensitive browser content only. Do not connect personal accounts or enter credentials.

## Implementation

- `src/preview-worker.ts` is the Preview-only Cloudflare Worker entrypoint. It creates the official Playwright MCP agent, serves both transports, and wraps the shared application Worker.
- `src/preview-request-handler.mjs` is supporting request-handling logic, not a Cloudflare Worker entrypoint. It routes MCP and OAuth paths through the OAuth provider and delegates all other requests to `src/application-worker.ts`.
- `src/application-worker.ts` is the shared application Cloudflare Worker entrypoint used directly in Production and underneath Preview.
- The workspace-root `wrangler.preview.jsonc` is the source of truth for the legacy workspace Preview-only `BROWSER` binding, `WorkspaceMCP` Durable Object, migration and compatibility settings. The workspace-root Production `wrangler.jsonc` remains separate. Independent projects own their own `projects/<id>/wrangler.jsonc` and `projects/<id>/wrangler.preview.jsonc` files.
- Preview MCP requires OAuth 2.1 authorization code flow with PKCE S256. Authorization additionally requires Turnstile and the shared Preview passphrase. The required `mcp:access` scope is always included and enforced by the request handler.
- OAuth state and tokens are stored in the Development KV namespace. The former workspace Preview deployment path that installed these secrets has been retired.
- The authorization page posts to a same-origin endpoint using `fetch`, then navigates to the validated OAuth callback. The strict `form-action 'self'` CSP is retained.
- MCP handler diagnostics include Cloudflare Ray ID, method/path, duration, exception class and redacted message/stack. Request bodies, authorization headers, OAuth tokens, passphrases and raw session IDs must not be logged. Session correlation uses truncated SHA-256 fingerprints.

## Historical verification status

- Earlier CI and deployed Preview runs verified OAuth bearer challenges on Streamable HTTP and SSE, protected-resource and authorization-server metadata, PKCE/CIMD discovery, and the health endpoint. These checks do not describe the current selected-project Preview workflow.
- The user confirmed successful ChatGPT OAuth authorization and authenticated Streamable HTTP tool use: tool discovery, `browser_tab_list` and a synthetic `browser_navigate` succeeded.
- The user separately verified SSE tool listing with Cloudflare AI Playground. This confirms SSE discovery; it is not evidence of an SSE tool invocation.
- A complete multi-operation Browser Run lifecycle and session continuity remain unverified. Browser Run may return provider rate limits; Cloudflare owns that quota. Do not add custom retries, session tracking, keep-alive or recovery logic without a separate design decision.
- Error 1101 was observed during earlier testing but was not reproduced by the later successful Streamable HTTP calls. The diagnostic instrumentation improves future investigation; it is not claimed as a root-cause fix.

## Operational guidance

1. Use local Playwright for current browser verification. The legacy hosted MCP workflow is retired.
2. Complete OAuth authorization before testing authenticated tools.
3. Serialize Browser Run acquisition attempts; avoid simultaneous session creation.
4. Use harmless synthetic operations and close any session created for testing.
5. Treat MCP tool discovery, tool invocation and Browser Run session lifecycle as separate verification claims.
