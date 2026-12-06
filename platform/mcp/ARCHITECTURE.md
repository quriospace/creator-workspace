# Runtime and browser provider architecture

## Protocol-neutral runtime

`platform/runtime/contracts.ts` defines API routes, capability/project modules and JSON-schema-based `RuntimeToolProvider` contracts. It has no imports from MCP, Cloudflare Browser Run or Playwright. Capability and project modules can publish generic tools through `toolProvider`.

The MCP-specific adapter lives in `platform/mcp/src/runtime-tool-adapter.ts`; it translates generic runtime tools into MCP registrations. The MCP gateway can therefore consume runtime capabilities without making runtime contracts depend on MCP SDK types. The built-in platform administration tools remain an MCP-specific provider.

## Browser capability and provider boundary

`platform/browser` owns browser capability contracts, input validation, operation semantics, provider selection and durable session coordination. Only `providers/cloudflare.ts` imports `@cloudflare/playwright`; the self-hosted adapter speaks the authenticated HTTP provider API. Both implement `BrowserExecutionProvider` and use the same provider-neutral `operations.ts`.

The session Durable Object owns application session identity, selected provider ID/handle, lifecycle, per-session serialization, tab metadata and state shared by REST and MCP. It does not call provider SDKs directly. Provider ID is persisted with each session so changing the configured default does not strand existing sessions.

The directory Durable Object serializes create requests, prunes expired identities through their session coordinators and enforces the application active-session limit from its own durable registry. It no longer queries Cloudflare's account-wide session list to enforce the application cap. Provider 429 errors remain provider-capacity errors, distinct from the app cap. Existing Durable Objects using the old `browserSessionId`, `selectedPageIndex` and `tabOrder` storage keys are migrated lazily on their next authenticated session request.

## Self-hosted lifecycle and scale

The self-hosted service uses one isolated BrowserContext per application session, per-session operation serialization, bounded concurrency, an idle reaper, graceful cleanup, health/metrics and container resource limits. Contexts share one Chromium process/container. A restart ends in-memory contexts; the coordinator detects expiry and clients can create new sessions.

The initial provider is intentionally single-replica because its in-memory session registry cannot route an existing session to another replica. Horizontal scaling requires durable session placement/leases and deterministic routing, or per-session execution containers behind a durable orchestrator. The current three-session application cap bounds initial resource consumption.

Session ownership is workspace-deployment scoped because the Worker currently uses a shared configured authentication principal. Random application session IDs are opaque capability handles, not per-end-user isolation. A multi-user deployment must bind verified principal/tenant IDs to sessions and enforce them in both REST and MCP adapters.

## Security and acceptance

Self-hosted API credentials are secrets. Compose binds loopback; expose only through TLS/private authenticated ingress. Browser navigation accepts HTTP/HTTPS but this does not prevent SSRF: enforce host egress policy blocking private, loopback, link-local and metadata ranges. Use synthetic data.

Both providers execute the same browser operation implementation. MCP/REST acceptance runs through the shared session coordinator; the self-hosted container acceptance separately verifies isolated contexts, capacity, navigation, tabs, screenshot and cleanup. Cloudflare Preview remains selected by default. Self-hosted Preview/Production verification requires a provisioned HTTPS endpoint, API token secret, egress policy and sufficient container capacity.
