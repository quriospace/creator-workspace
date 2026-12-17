# Preview browser MCP

## Decisions

- Use Cloudflare's official `@cloudflare/playwright-mcp` package for browser operations in isolated PR Previews. ChatGPT/Workbench is the primary MCP client; Cloudflare owns Browser Run session creation, identifiers, quotas and inactivity expiry.
- The official package owns MCP tool definitions and browser operations. The workspace exposes it without implementing a parallel browser/session-management layer.
- Streamable HTTP is exposed at `/mcp`; legacy SSE is exposed at `/sse` and `/sse/message`. Both transports use the same official agent and `WorkspaceMCP` Durable Object.
- The integration is Preview-only. Production does not build the package or receive the Browser binding. Non-MCP requests continue through the standard application Worker.
- Use synthetic, disposable, non-sensitive browser content only. Do not connect personal accounts or enter credentials.

## Implementation

- `src/preview-worker.ts` creates the official Playwright MCP agent and serves both transports.
- `src/preview-worker-router.mjs` routes MCP and OAuth paths through the OAuth provider and delegates all other requests to `src/worker.ts`.
- `wrangler.preview.jsonc` is the source of truth for the Preview-only `BROWSER` binding, `WorkspaceMCP` Durable Object, migration and compatibility settings. Production `wrangler.jsonc` remains separate.
- Preview MCP requires OAuth 2.1 authorization code flow with PKCE S256. Authorization additionally requires Turnstile and the shared Preview passphrase. The required `mcp:access` scope is always included and enforced by the request handler.
- OAuth state and tokens are stored in the Development KV namespace. Preview secrets are installed by the trusted deployment workflow; they are not Vite variables.
- The authorization page posts to a same-origin endpoint using `fetch`, then navigates to the validated OAuth callback. The strict `form-action 'self'` CSP is retained.
- MCP handler diagnostics include Cloudflare Ray ID, method/path, duration, exception class and redacted message/stack. Request bodies, authorization headers, OAuth tokens, passphrases and raw session IDs must not be logged. Session correlation uses truncated SHA-256 fingerprints.

## Verification status

- CI and the deployed Preview smoke test verify OAuth bearer challenges on Streamable HTTP and SSE, protected-resource and authorization-server metadata, PKCE/CIMD discovery, the health endpoint and the deployed application UI. They do not complete authenticated MCP requests.
- The user confirmed successful ChatGPT OAuth authorization and authenticated Streamable HTTP tool use: tool discovery, `browser_tab_list` and a synthetic `browser_navigate` succeeded.
- The user separately verified SSE tool listing with Cloudflare AI Playground. This confirms SSE discovery; it is not evidence of an SSE tool invocation.
- A complete multi-operation Browser Run lifecycle and session continuity remain unverified. Browser Run may return provider rate limits; Cloudflare owns that quota. Do not add custom retries, session tracking, keep-alive or recovery logic without a separate design decision.
- Error 1101 was observed during earlier testing but was not reproduced by the later successful Streamable HTTP calls. The diagnostic instrumentation improves future investigation; it is not claimed as a root-cause fix.

## Operational guidance

1. Complete `/validate-workspace` and wait for the exact PR HEAD's **PR validation** check to succeed. Request Preview with `/deploy-preview` and wait for build, deploy and smoke checks. If the PR changes during the build, retry with `/deploy-preview` after validation succeeds for the new HEAD.
2. Complete OAuth authorization before testing authenticated tools.
3. Serialize Browser Run acquisition attempts; avoid simultaneous session creation.
4. Use harmless synthetic operations and close any session created for testing.
5. Treat MCP tool discovery, tool invocation and Browser Run session lifecycle as separate verification claims.
