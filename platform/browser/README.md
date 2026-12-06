# Browser execution providers

Browser execution is a platform capability, not an MCP implementation. Durable Objects own opaque application session IDs, provider selection, per-session operation serialization, tab state, active-session accounting and REST/MCP state sharing. Provider adapters own browser resource creation, health, execution and release.

## Providers

- `BROWSER_PROVIDER=cloudflare` (default) uses the Cloudflare Browser Run binding and preserves existing deployments.
- `BROWSER_PROVIDER=self-hosted` uses the authenticated HTTP API exposed by the self-hosted Playwright container. Set `SELF_HOSTED_BROWSER_API_URL` and Worker secret `SELF_HOSTED_BROWSER_API_TOKEN`.

Both providers execute the same operation implementation in `operations.ts`; session identity, tab metadata and operation contracts do not contain provider-specific APIs. The MCP adapter translates protocol-neutral runtime tools into MCP registrations. REST calls use the same session coordinator.

## Self-hosted deployment

Run `docker compose -f platform/browser/self-hosted/compose.yaml up --build -d` from the repository root after setting a random 32+ character `BROWSER_API_TOKEN`. Configure the Worker with `BROWSER_PROVIDER=self-hosted`, `BROWSER_ENABLED=true`, `SELF_HOSTED_BROWSER_API_URL=https://your-private-browser-api.example` and secret `SELF_HOSTED_BROWSER_API_TOKEN` equal to the container token. Compose binds to host loopback; expose it only through TLS reverse proxy or private authenticated tunnel. Never publish port 8788 directly.

Each application session gets a separate Playwright BrowserContext (isolated cookies, storage and pages). Operations are serialized, idle contexts are reaped, graceful shutdown closes contexts, and health/metrics expose counts without page data. Container CPU, memory, PID and shared-memory limits are explicit. Provider restart makes sessions absent; the durable coordinator detects and reports expiry.

## Isolation, scaling and operations

Contexts share one Chromium process and container resource envelope. The default active-session limit is three. Keep one replica unless a shared session registry and deterministic routing are added; the in-memory session map is not horizontally scalable. Higher scale requires durable session placement/leases and deterministic routing or per-session execution containers.

Monitor active sessions, capacity responses, restarts, memory/CPU, latency and browser launch failures. Browser data is ephemeral and not logged. Apply host/network egress controls before exposure: HTTP/HTTPS validation is not an SSRF firewall. Block loopback, private, link-local and cloud metadata destinations; deny access to Docker APIs, control planes and secrets. API token auth does not replace TLS, network policy or rate limiting.

## Independent switches

- `MCP_ENABLED` controls MCP transport.
- `BROWSER_ENABLED` controls browser REST capability/provider.
- `MCP_BROWSER_TOOLS_ENABLED` controls browser tools exposed through MCP and requires both above.
- `BROWSER_PROVIDER` selects provider and defaults to `cloudflare`.

Legacy `MCP_BROWSER_ENABLED` remains a compatibility alias for both browser capability and MCP browser tools. Production defaults remain disabled.
