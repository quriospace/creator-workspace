# Browser execution direction

## Decision

Use Cloudflare's official `@cloudflare/playwright-mcp` package as the browser-operation implementation in every isolated PR Preview. The package is published from [`cloudflare/browser-run/packages/playwright-mcp-cloudflare`](https://github.com/cloudflare/browser-run/tree/main/packages/playwright-mcp-cloudflare). ChatGPT/Workbench is the primary MCP client. This is a Preview-only developer integration, not an application capability or Production service.

- Cloudflare owns Browser Run session creation, provider identifiers, quotas and inactivity expiry.
- The official Playwright MCP package owns browser operations and MCP tool definitions.
- ChatGPT chooses tools, sequences operations, interprets results and decides whether a new MCP connection is appropriate.
- Kit exposes Streamable HTTP at `/mcp` and legacy SSE at `/sse` (with `/sse/message`). Both transports use the official agent and tool definitions. All non-MCP requests continue through the standard application Worker.
- Production never builds this package or receives the Browser binding.

Do not implement custom navigation, clicking, DOM inspection, screenshots, tab management, session APIs, session directories, active-session accounting, heartbeats, keep-alive, retries, re-acquisition or browser recovery.

## Preview integration

- Every deployed PR Preview uses `src/preview-worker.ts` and includes the official `WorkspaceMCP` Durable Object and Cloudflare Preview-only `BROWSER` binding. There is no opt-in flag or alternate Preview mode.
- The checked-in `wrangler.preview.jsonc` is the declarative source of truth for Preview bindings, variables, migrations, compatibility flags and worker-first routes. `wrangler.jsonc` remains Production configuration and is unchanged.
- The Preview-only `no_websocket_standard_binary_type` compatibility flag is required by the pinned Cloudflare Playwright adapter.
- The pinned package is `@cloudflare/playwright-mcp@0.0.6`, with `agents@0.0.109`, `zod@3.25.76` and `zod-to-json-schema@3.25.2 installed for Preview builds only. The Zod pins preserve object input schemas for the official MCP tool definitions.
- The Preview endpoint is anonymous and has no authentication. Use only synthetic, disposable, non-sensitive content. Do not connect personal accounts or enter credentials.
- `/mcp/health` is a readiness endpoint. It does not itself send MCP initialize or invoke a browser tool, but a Worker request still loads the module.
- The Preview Worker logs 5xx MCP handler responses with request method/path, response status/content type, Cloudflare Ray ID, duration and a bounded body excerpt. Thrown handler exceptions are logged with message and bounded stack before being rethrown; successful tool content is not logged.

## Application route preservation

`src/preview-worker.ts` handles `/mcp`, `/mcp/health`, `/sse` and `/sse/message`. Both MCP transports are routed to the same official agent binding. Every other request is delegated to `src/worker.ts`, preserving the existing `/api/*` dispatcher and Static Assets behaviour. The integration does not replace the application Worker or change project routes.

## Lifecycle facts and observed limitations

Cloudflare Browser Run owns provider sessions and quota enforcement. Kit does not own or independently track the provider's concurrency limit.

The supervised Workbench event-log experiment on 2026-12-12 recorded three Browser Run acquisition attempts within approximately 2 ms. Two returned the plain-text body `Rate limit exceeded`; the third returned a session successfully and was later closed. The integration attempted to parse the two plain-text error bodies as JSON, replacing the useful provider message with a JSON parse error. This demonstrates that concurrent acquisition can encounter a rate-limit response, but it does not establish an exact concurrency threshold, retry-after interval, or whether every acquisition path shares the same quota. The integration's displayed status 500 is not proof of the provider's HTTP status; the raw status was not retained in that event.

Subsequent verification established:
- The Quick Tunnel custom MCP connection can list all 18 tools with object input schemas.
- A direct Browser Run acquisition succeeded and its session was explicitly closed.
- Browser operations invoked through the connected MCP returned Cloudflare Worker Error 1101. The same error was observed for tab listing and tab creation, and a later navigation attempt. These failures do not establish successful browser execution.
- A final active-session listing was empty.

Until the Worker Error 1101 is diagnosed and a complete lifecycle is verified, do not claim that the deployed MCP can navigate, reuse a Browser Run session, or recover by opening a fresh session. Do not run acquisition requests concurrently as a default strategy; serialize acquisition attempts while the provider's effective limit is unknown. Preserve raw response status, content type and body in diagnostics before attempting JSON parsing.

## Validation and supervised experiment

CI installs the pinned build dependencies and bundles the Preview Worker. The deployed discovery smoke test initializes the supported MCP transports, calls `tools/list`, and checks every input schema has root type `object`. It does not invoke browser tools, create a page or navigate to a site. Browser Run operation and lifecycle remain a separate supervised experiment.

A complete lifecycle verification must:
1. Connect to the Preview MCP endpoint and record initialize/tool discovery.
2. Invoke several harmless operations in one MCP session and verify their results.
3. Close that browser session and verify it is no longer active.
4. Establish a genuinely fresh MCP/browser session, perform a different harmless operation, then close it.
5. Confirm no sessions remain active and record any provider rate-limit responses without losing their original status/body.

Do not infer that an MCP session ID proves a Browser Run session is alive. Do not test idle expiry in the initial lifecycle pass. Authentication, personal-account sign-in and Production deployment are out of scope.
