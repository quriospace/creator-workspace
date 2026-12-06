# Workspace MCP gateway

The workspace Worker optionally exposes Streamable HTTP MCP at `/mcp`. MCP is a protocol adapter over protocol-neutral runtime tool providers declared by project/capability modules through `toolProvider` in `platform/runtime/contracts.ts`. The MCP-specific adapter lives in `platform/mcp/src/runtime-tool-adapter.ts`; runtime contracts do not import MCP types.

## Independent enablement

- `MCP_ENABLED=false` disables MCP transport.
- `BROWSER_ENABLED=false` disables browser REST capability and provider sessions.
- `MCP_BROWSER_TOOLS_ENABLED=false` independently controls browser tool exposure through MCP and requires both capabilities above.
- Legacy `MCP_BROWSER_ENABLED` remains a compatibility alias for browser capability and MCP browser tools.
- `BROWSER_PROVIDER=cloudflare` is the backward-compatible default; `self-hosted` selects the container API provider.

## Browser capability

MCP tools and versioned REST routes under `/api/v1/sessions` share the provider-neutral session coordinator. See [platform/browser/README.md](../browser/README.md) and [architecture](ARCHITECTURE.md). Both providers use the same browser operation implementation and acceptance contract.

## Authentication

Bearer authentication is the default when enabled. Configure `MCP_BEARER_TOKEN` as a Worker secret, or use Cloudflare Access. Anonymous mode requires explicit `MCP_AUTH_MODE=none` and should only be used for supervised isolated tests with disposable data.
