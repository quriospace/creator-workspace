# Runtime and browser provider architecture

`platform/runtime` defines protocol-neutral API and tool-provider contracts. It has no imports from MCP, Cloudflare Browser Run or Playwright. Project/capability modules expose generic `toolProvider` definitions; an MCP adapter translates JSON-schema contracts into MCP registrations.

`platform/browser` owns browser capability contracts, operation semantics, provider selection and durable session coordination. The coordinator owns application session identity, lifecycle, active-session accounting, operation serialization, selected-tab metadata and REST/MCP state sharing. It does not call provider SDKs directly.

`platform/browser/provider.ts` selects a `BrowserExecutionProvider`. Only the Cloudflare adapter imports `@cloudflare/playwright`; the self-hosted adapter speaks the authenticated HTTP provider API. Both implement create/status/close/execute and share `operations.ts`. The MCP gateway is an adapter; MCP transport enablement is independent of browser capability enablement.

The directory Durable Object serializes create requests, prunes expired identities through session coordinators and enforces the application active-session limit from its own durable registry. It no longer queries Cloudflare account-wide sessions. Provider 429 errors remain provider-capacity errors, distinct from the app cap. Each session Durable Object stores provider selection/handle and tab state; provider loss is detected and stale state is cleared.

Cloudflare Browser Run remains the default. Self-hosted uses one isolated BrowserContext per session, bounded concurrency, inactivity reaper, graceful cleanup, health/metrics and container resource limits. A restart ends in-memory contexts; coordinators detect expiry. Contexts share one Chromium process and container, so the initial service is single-replica. Horizontal scale requires durable session placement/leases and deterministic routing.

Self-hosted API credentials are secrets. Compose binds loopback; expose only through TLS/private authenticated ingress. Browser navigation accepts HTTP/HTTPS but this does not prevent SSRF: enforce host egress policy blocking private, loopback, link-local and metadata ranges. Use synthetic data.

Acceptance uses the same operation implementation and MCP/REST session contract for both providers. Cloudflare Preview remains selected by default. Self-hosted verification requires a provisioned HTTPS endpoint, API token, egress policy and adequate container capacity.