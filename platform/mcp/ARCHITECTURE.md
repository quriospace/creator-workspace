# Runtime and browser provider architecture

## Protocol-neutral runtime

`platform/runtime/contracts.ts` defines API routes, capability/project modules and JSON-schema-based `RuntimeToolProvider` contracts. It has no imports from MCP, Cloudflare Browser Run or Playwright. Capability and project modules can publish generic tools through `toolProvider`.

The MCP-specific adapter lives in `platform/mcp/src/runtime-tool-adapter.ts`; it translates generic runtime tools into MCP registrations. The MCP gateway can therefore consume runtime capabilities without making runtime contracts depend on MCP SDK types. The built-in platform administration tools remain an MCP-specific provider.

## Browser capability and provider boundary

`platform/browser` owns browser capability contracts, input validation, operation semantics, provider selection and durable session coordination. Only `providers/cloudflare.ts` imports `@cloudflare/playwright`; Cloudflare Browser Run is the sole execution provider.

The session Durable Object owns application session identity, selected provider ID/handle, lifecycle, per-session serialization, tab metadata and state shared by REST and MCP. It does not call provider SDKs directly. Provider ID is persisted with each session so changing the configured default does not strand existing sessions.

The directory Durable Object serializes create requests, prunes expired identities through their session coordinators and enforces the application active-session limit from its own durable registry. It no longer queries Cloudflare's account-wide session list to enforce the application cap. Provider 429 errors remain provider-capacity errors, distinct from the app cap. Existing Durable Objects using the old `browserSessionId`, `selectedPageIndex` and `tabOrder` storage keys are migrated lazily on their next authenticated session request.

Session ownership is workspace-deployment scoped because the Worker currently uses a shared configured authentication principal. Random application session IDs are opaque capability handles, not per-end-user isolation. A multi-user deployment must bind verified principal/tenant IDs to sessions and enforce them in both REST and MCP adapters.

## Security and acceptance

Browser navigation accepts HTTP/HTTPS but this does not prevent SSRF. Preview acceptance uses synthetic data. MCP/REST operations share the durable session coordinator and Cloudflare Browser Run provider.

GitHub Actions browser tests and deployed Preview UI smoke tests execute on GitHub-hosted runners using local Chromium or fake contexts; they do not acquire Browser Run sessions. Live Browser Run usage is reserved for ChatGPT-driven sessions.

Projects may export browserBootstraps from their server module. MCP discovery lists each project bootstrap ID, description and input schema. Session creation optionally executes one bootstrap in the new session through a narrow browser-operation facade and closes the session if setup fails. Project-owned bootstrap code establishes state and remains separate from automated tests.
