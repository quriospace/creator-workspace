# Browser execution direction

## Decision

Use Cloudflare's official `@cloudflare/playwright-mcp` package as the browser-operation implementation for supervised Preview experiments. It is an optional developer endpoint layered onto the general-purpose PR Preview Worker, not the purpose of Preview and not an application capability.

- Cloudflare owns Browser Run session creation, provider identifiers, quotas and inactivity expiry.
- The official Playwright MCP package owns browser operations and MCP tool definitions.
- ChatGPT chooses tools, sequences operations, interprets results and decides whether a new MCP connection is appropriate.
- Kit only hosts/routes the optional Preview endpoint. All non-MCP requests continue through the standard application Worker.
- Production never builds this package or receives the Browser binding.

Do not implement custom navigation, clicking, DOM inspection, screenshots, tab management, session APIs, session directories, active-session accounting, heartbeats, keep-alive, retries, re-acquisition or browser recovery.

## Opt-in Preview integration

- The repository Actions variable `PREVIEW_BROWSER_MCP_ENABLED` controls this optional integration. It defaults to `false`; ordinary Preview builds use `src/worker.ts` and have no Browser Run binding or browser MCP Durable Object.
- When explicitly enabled, Preview builds use `src/preview-worker.ts`, export the official agent as `WorkspaceMCP`, bind it as `MCP_OBJECT`, and provide Cloudflare's Preview-only `BROWSER` binding.
- The Preview-only `no_websocket_standard_binary_type` compatibility flag is required by the pinned Cloudflare Playwright adapter.
- The pinned `@cloudflare/playwright-mcp` version is `0.0.6`; `agents` is pinned to `0.0.109`. These match the versions previously used by the now-retired standalone remote Worker.
- The Preview endpoint is anonymous and has no authentication. Enable it only for a supervised experiment and use synthetic, disposable, non-sensitive content. Do not connect personal accounts or enter credentials.
- The `/mcp/health` endpoint is a readiness check only. It does not initialize MCP or invoke browser tools.

## Application route preservation

`src/preview-worker.ts` handles only `/mcp` and `/mcp/health`. Every other request is delegated to `src/worker.ts`, preserving the existing `/api/*` dispatcher and Static Assets behaviour. The optional integration does not replace the application Worker or change project routes.

## Lifecycle facts and unresolved runtime questions

Cloudflare Agents Streamable HTTP uses an MCP session ID to route subsequent requests to the same logical Durable Object agent. Reconnecting the HTTP/SSE stream with the same MCP session ID is not a fresh MCP session; a new initialize request creates a new logical MCP session identity.

The official Cloudflare Playwright MCP factory creates its browser connection promise at module scope and retains that connection for the generated agent class. The Cloudflare Playwright adapter acquires a Browser Run session through its launch path when a browser connection is established. The WebSocket transport close handler reports closure; it does not implement a browser reacquisition loop.

Source inspection does not establish these runtime behaviours, which must not be guessed:

1. Whether each new MCP Durable Object gets an independent official Playwright connection and Browser Run session.
2. Whether the module-scope connection promise is shared across Durable Object instances in a Worker isolate.
3. Whether an agent/DO restart creates a new Browser Run session or reuses a stale connection.
4. Whether Browser Run expiry errors reach ChatGPT with enough status and message detail to guide recovery.
5. Whether the ChatGPT MCP client can start a genuinely fresh MCP session after an expired browser connection.
6. How concurrent MCP clients are isolated by the official package and Preview deployment.

Do not add Kit-owned recovery logic to compensate for an unverified result.

## Validation and supervised experiment

CI may build the optional Preview Worker and check `GET /mcp/health`. It must not send MCP initialize requests, invoke browser tools, create Browser Run sessions or wait for inactivity expiry.

After the trusted Preview configuration is available on `main`, a separately authorized experiment can establish the remaining lifecycle facts:

1. Connect ChatGPT to the Preview `/mcp` endpoint and record MCP initialization/tool discovery.
2. Invoke one harmless browser operation and record the provider-side session observation.
3. Repeat an operation in the same MCP session and check whether the same browser session is reused.
4. Start a genuinely fresh MCP session and compare the provider-side session observation.
5. Record errors and session state; do not infer that a browser is alive from the MCP session ID alone.

The account's Browser Run quota is limited. Prepare the endpoint, disposable test target, observation method and exact sequence before authorizing live Browser Run use. Do not intentionally wait for idle expiry in the initial experiment. Test expiry separately only if necessary and separately authorized.

Authentication, personal-account sign-in and Production deployment are explicitly out of scope.
