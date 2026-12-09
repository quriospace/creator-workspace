# Workspace MCP gateway

The workspace Worker optionally exposes Streamable HTTP MCP at `/mcp`. MCP is a protocol adapter over protocol-neutral runtime tool providers declared by project/capability modules through `toolProvider` in `platform/runtime/contracts.ts`. The MCP-specific adapter lives in `platform/mcp/src/runtime-tool-adapter.ts`; runtime contracts do not import MCP types.

## Independent enablement

- `MCP_ENABLED=false` disables MCP transport.
- `BROWSER_ENABLED=false` disables browser REST capability and provider sessions.
- `MCP_BROWSER_TOOLS_ENABLED=false` independently controls browser tool exposure through MCP and requires both capabilities above.
- Legacy `MCP_BROWSER_ENABLED` remains a compatibility alias for browser capability and MCP browser tools.
- Cloudflare Browser Run is the sole browser execution provider; no separately hosted browser service is required.

## Browser capability

MCP tools and versioned REST routes under `/api/v1/sessions` share the durable session coordinator and Cloudflare Browser Run provider. Projects may export browserBootstraps from their server module. browser_bootstraps_list discovers their IDs, descriptions and input schemas; browser_session_create accepts optional projectId, bootstrapId and bootstrapInput. The selected project script runs after session creation using a narrow browser-operation facade. If bootstrap fails, the new session is closed. Bootstrap code is project-owned and establishes state; it is not a test.\n\nGitHub Actions browser tests and deployed Preview UI smoke tests use local Playwright/Chromium on GitHub-hosted runners. They never acquire Browser Run sessions. Browser Run is reserved for live ChatGPT-driven browser sessions.

## Authentication

Bearer authentication is the default when enabled. Configure `MCP_BEARER_TOKEN` as a Worker secret, or use Cloudflare Access. Anonymous mode requires explicit `MCP_AUTH_MODE=none` and should only be used for supervised isolated tests with disposable data.
