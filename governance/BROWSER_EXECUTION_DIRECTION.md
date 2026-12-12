# Browser execution direction

## Decision

Use Cloudflare's official `@cloudflare/playwright-mcp` package as the browser-operation implementation in every isolated PR Preview. ChatGPT is the primary MCP client. This is a Preview-only developer integration, not an application capability or Production service.

- Cloudflare owns Browser Run session creation, provider identifiers, quotas and inactivity expiry.
- The official Playwright MCP package owns browser operations and MCP tool definitions.
- ChatGPT chooses tools, sequences operations, interprets results and decides whether a new MCP connection is appropriate.
- Kit exposes Streamable HTTP at `/mcp` for Workbench and legacy SSE at `/sse` for Cloudflare Playground. Both transports use the official agent and tool definitions. All non-MCP requests continue through the standard application Worker.
- Production never builds this package or receives the Browser binding.

Do not implement custom navigation, clicking, DOM inspection, screenshots, tab management, session APIs, session directories, active-session accounting, heartbeats, keep-alive, retries, re-acquisition or browser recovery.

## Preview integration

- Every deployed PR Preview uses `src/preview-worker.ts` and includes the official `WorkspaceMCP` Durable Object and Cloudflare Preview-only `BROWSER` binding. There is no opt-in flag or alternate Preview mode.
- The checked-in `wrangler.preview.jsonc` is the declarative source of truth for Preview bindings, variables, migrations, compatibility flags and worker-first routes. `wrangler.jsonc` remains Production configuration and is unchanged.
- The Preview-only `no_websocket_standard_binary_type` compatibility flag is required by the pinned Cloudflare Playwright adapter.
- The pinned `@cloudflare/playwright-mcp` version is `0.0.6`; `agents` is pinned to `0.0.109`. They are installed as Preview build-time dependencies, not added to the Production Worker bundle.
- The Preview endpoint is anonymous and has no authentication. Use only synthetic, disposable, non-sensitive content. Do not connect personal accounts or enter credentials.
- `/mcp/health` is a readiness endpoint. It does not itself send MCP initialize or invoke a browser tool, but a Worker request still loads the module.

## Application route preservation

`src/preview-worker.ts` handles `/mcp`, `/mcp/health`, `/sse` and `/sse/message`. Both MCP transports are routed to the same official agent binding. Every other request is delegated to `src/worker.ts`, preserving the existing `/api/*` dispatcher and Static Assets behaviour. The integration does not replace the application Worker or change project routes.

## Lifecycle facts and unresolved runtime questions

Cloudflare Agents Streamable HTTP uses an MCP session ID to route subsequent requests to the same logical Durable Object agent. Reconnecting the HTTP/SSE stream with the same session ID is not a fresh MCP session; a new initialize request creates a new logical MCP session identity.

The official Cloudflare Playwright MCP factory creates its browser connection promise at module scope and retains that connection for the generated agent class. The Cloudflare Playwright adapter acquires a Browser Run session through its launch path when a browser connection is established. The WebSocket transport close handler reports closure; it does not implement a browser reacquisition loop.

Source inspection does not establish these runtime behaviours, which must not be guessed:

1. Whether each new MCP Durable Object gets an independent official Playwright connection and Browser Run session.
2. Whether the module-scope connection promise is shared across Durable Object instances in a Worker isolate or triggers acquisition during Worker module initialization.
3. Whether an agent/DO restart creates a new Browser Run session or reuses a stale connection.
4. Whether Browser Run expiry errors reach ChatGPT with enough status and message detail to guide recovery.
5. Whether the ChatGPT MCP client can start a genuinely fresh MCP session after an expired browser connection.
6. How concurrent MCP clients are isolated by the official package and Preview deployment.

Until the supervised runtime experiment establishes module initialization behaviour, do not assume Preview deployment, cold starts, health checks or ordinary application requests are quota-neutral. Do not add Kit-owned recovery logic to compensate for an unverified result.

## Validation and supervised experiment

CI installs the pinned build dependencies and bundles the Preview Worker. After deployment, a discovery smoke test initializes both `/mcp` and `/sse`, calls `tools/list`, and checks every input schema has root type `object`. It does not invoke browser tools, create a page or navigate to a site. Browser Run operation and lifecycle remain a separate supervised experiment.

A separately authorized experiment can establish the remaining lifecycle facts:

1. Connect Workbench/ChatGPT to Preview `/mcp`, or Cloudflare Playground to `/sse`, and record MCP initialization/tool discovery.
2. Invoke one harmless browser operation and record the provider-side session observation.
3. Repeat an operation in the same MCP session and check whether the same browser session is reused.
4. Start a genuinely fresh MCP session and compare the provider-side session observation.
5. Record errors and session state; do not infer that a browser is alive from the MCP session ID alone.

The account's Browser Run quota is limited. Prepare the endpoint, disposable test target, observation method and exact sequence before authorizing live Browser Run use. Do not intentionally wait for idle expiry in the initial experiment. Test expiry separately only if necessary and separately authorized.

Authentication, personal-account sign-in and Production deployment are explicitly out of scope.
