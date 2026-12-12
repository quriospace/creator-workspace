# Browser execution direction

## Decision

Use Cloudflare's official `@cloudflare/playwright-mcp` package as the browser-operation implementation for supervised Preview experiments. Host it in the existing per-PR Cloudflare Worker Preview and expose its Streamable HTTP MCP endpoint at `/mcp`.

This is a hosting and integration choice, not a decision to build browser capabilities into Kit:

- Cloudflare owns Browser Run session creation, provider identifiers, quotas and inactivity expiry.
- The official Playwright MCP package owns browser operations and MCP tool definitions.
- ChatGPT chooses tools, sequences operations, interprets results and decides whether a new MCP connection is appropriate.
- Kit only routes the Preview MCP endpoint to the official agent and provides trusted Preview configuration.
- Production continues to build the existing Worker entrypoint without the Playwright MCP package or Browser binding.

Do not implement custom navigation, clicking, DOM inspection, screenshots, tab management, session APIs, session directories, active-session accounting, heartbeats, keep-alive, retries, re-acquisition or browser recovery.

## Preview integration

- `src/preview-worker.ts` is selected only for the Preview build. `src/worker.ts` remains the Production entrypoint.
- The Preview Worker exposes `/mcp` and exports the official agent as the existing `WorkspaceMCP` Durable Object class.
- Preview binds `MCP_OBJECT` to `WorkspaceMCP` and provides the Cloudflare `BROWSER` binding.
- The pinned `@cloudflare/playwright-mcp` version is `0.0.6`, aligned with the repository's existing remote integration. The matching `agents` version is `0.0.109`.
- The Preview-only `no_websocket_standard_binary_type` compatibility flag is required by the pinned Cloudflare Playwright adapter.
- Preview authentication is intentionally out of scope and remains anonymous. Use only synthetic, disposable content.

The `/mcp/health` endpoint is only a deployment/readiness check. It does not send an MCP initialize request or call a browser tool. A health response does not establish that MCP initialization, tool discovery or Browser Run acquisition works.

## Lifecycle facts and unresolved runtime questions

Cloudflare Agents Streamable HTTP uses an MCP session ID to route subsequent requests to the same logical Durable Object agent. Reconnecting the HTTP/SSE stream with the same MCP session ID is not equivalent to starting a new MCP session; a fresh initialize request creates a new logical MCP session identity.

The official Cloudflare Playwright MCP factory creates its browser connection promise at module scope and retains that connection for the generated agent class. The Cloudflare Playwright adapter acquires a Browser Run session through its launch path when a browser connection is established. The WebSocket transport close handler reports closure; it does not implement a browser reacquisition loop.

Source inspection does not establish these runtime behaviours, which must not be guessed:

1. Whether each new MCP Durable Object gets an independent official Playwright connection and Browser Run session.
2. Whether the module-scope connection promise is shared across Durable Object instances in a Worker isolate.
3. Whether an agent/DO restart creates a new Browser Run session or reuses a stale connection.
4. Whether Browser Run expiry errors reach ChatGPT with enough status and message detail to guide recovery.
5. Whether the ChatGPT MCP client can start a genuinely fresh MCP session after an expired browser connection.
6. How concurrent MCP clients are isolated by the official package and the Preview deployment.

Do not add Kit-owned recovery logic to compensate for an unverified result.

## Validation and supervised experiment

Automated validation may build the Preview Worker and check `GET /mcp/health`. It must not send MCP initialize requests, invoke browser tools, create Browser Run sessions or wait for inactivity expiry.

After the Preview configuration is available on `main`, a supervised experiment can establish the remaining lifecycle facts:

1. Connect ChatGPT to the Preview `/mcp` endpoint and record MCP initialization/tool discovery.
2. Invoke one harmless browser operation and record the provider-side session observation.
3. Repeat an operation in the same MCP session and check whether the same browser session is reused.
4. Start a genuinely fresh MCP session and compare the provider-side session observation.
5. Record errors and session state; do not infer that a browser is alive from the MCP session ID alone.

The account's Browser Run quota is limited. Prepare the endpoint, disposable test target, observation method and exact sequence before authorizing any live Browser Run use. Do not intentionally wait for idle expiry in the initial experiment. Test expiry separately only if necessary and separately authorized.

Authentication, personal-account sign-in and production deployment are explicitly out of scope.


### Module initialization caution

The official factory calls `createConnection()` at module scope and retains its promise. Source inspection does not establish whether this promise acquires Browser Run during Worker-isolate initialization or only when browser functionality is first used. Therefore, do not assume that a Preview deployment or ordinary HTTP request is quota-neutral merely because the automated MCP check does not send an initialize request or invoke a browser tool. Observe provider-side sessions during the first explicitly authorized Preview experiment and record whether module initialization itself causes acquisition.
