# Workspace MCP gateway

The workspace Worker optionally exposes Streamable HTTP MCP at `/mcp`. MCP is a protocol adapter over protocol-neutral runtime tool providers declared by project/capability modules through `toolProvider` in `platform/runtime/contracts.ts`. The MCP-specific adapter lives in `platform/mcp/src/runtime-tool-adapter.ts`; runtime contracts do not import MCP types.

## Independent enablement

- `MCP_ENABLED=false` disables MCP transport.
- `BROWSER_ENABLED=false` disables browser REST capability and provider sessions.
- `MCP_BROWSER_TOOLS_ENABLED=false` independently controls browser tool exposure through MCP and requires both capabilities above.
- Legacy `MCP_BROWSER_ENABLED` remains a compatibility alias for browser capability and MCP browser tools.
- Cloudflare Browser Run is the sole browser execution provider; no separately hosted browser service is required.

## Browser capability

MCP tools and versioned REST routes under `/api/v1/sessions` share the durable session coordinator and Cloudflare Browser Run provider. Projects may export `browserBootstraps` from their server module. `browser_bootstraps_list` discovers their IDs, descriptions and input schemas; `browser_session_create` accepts optional `projectId`, `bootstrapId` and `bootstrapInput`. The selected project script runs after session creation using a narrow browser-operation facade. If bootstrap fails, the new session is closed. Bootstrap code is project-owned and establishes state; it is not a test.

## Live smoke test

The explicit live smoke test checks MCP tool discovery and, when browser tools are enabled, creates real Browser Run sessions to verify navigation, tab operations, concurrent-session isolation, reset, screenshot output, REST/MCP shared state in both directions, and cleanup. It is intentionally not part of routine CI because it consumes Browser Run capacity.

Set `MCP_ENDPOINT` to the deployed `/mcp` URL and `MCP_AUTH_HEADER` to the complete authorization header value (for bearer auth, `Bearer <token>`). Then run:

```sh
npm run mcp:smoke
```

Set `MCP_BROWSER_TOOLS_ENABLED=true` to run the full browser-session smoke test; otherwise the script checks the platform MCP tools only. `MCP_BROWSER_ENABLED=true` remains supported for compatibility. The browser smoke test creates two sessions and closes both even when an assertion fails. It waits 20 seconds between Browser Run acquisitions by default; adjust `MCP_BROWSER_CREATE_COOLDOWN_MS` only when the provider's rate limits permit it. Use a disposable Preview deployment, never Production, and do not use sensitive data.

## Authentication

Bearer authentication is the default when enabled. Configure `MCP_BEARER_TOKEN` as a Worker secret, or use Cloudflare Access. Anonymous mode requires explicit `MCP_AUTH_MODE=none` and should only be used for supervised isolated tests with disposable data.
