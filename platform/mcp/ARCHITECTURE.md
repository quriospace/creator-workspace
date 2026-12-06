# Workspace MCP gateway and browser provider

## Purpose and deployment boundary

The existing workspace Worker optionally exposes MCP Streamable HTTP at `/mcp`, alongside application APIs and static assets. There is no separately deployed browser MCP Worker. MCP is a protocol adapter over explicit platform, project, capability and integration tool providers; browser automation is only the first provider.

## Tool-provider contract

A provider has a stable ID and registers explicitly named tools with descriptions and validated input schemas. Registration receives the environment, build type, selected project catalogue and service contexts. Capability modules may register providers only when active; project providers register only when the project is selected. Provider IDs and tool names must be unique.

Providers own authorization requirements, execution limits, errors and any optional state. Tools must not be arbitrary HTTP proxies or unrestricted JavaScript execution. Mutating tools must be explicitly permissioned.

## Session contract

MCP connection lifecycle, per-invocation execution context and provider sessions are distinct:

- MCP transport sessions belong to the gateway and MCP SDK.
- Tool execution receives request-scoped identity, permissions, cancellation and metadata.
- Provider sessions are optional and provider-owned. Stateless tools do not allocate Durable Objects.
- Browser Run uses a directory Durable Object to serialize creation and cap active account sessions, plus one Durable Object per browser session to persist provider session identity and selected tab.
- MCP and versioned REST endpoints under `/api/v1/sessions` call the same browser session controller.

## Browser provider

Cloudflare Browser Run supplies Chromium. The kit owns session identity, reconnection, lifecycle, limits, MCP tools, REST routes, validation and error mapping. The provider uses `@cloudflare/playwright` acquire/connect APIs.

Tools cover session create/status/reset/close, tabs, navigation, snapshots, screenshots and bounded interactions. Arbitrary JavaScript evaluation and console/network diagnostics are excluded. Navigation accepts HTTP/HTTPS only. Sessions request a 10-minute inactivity keep-alive; this is not a maximum total duration or a way around provider quotas.

## Security and lifecycle

- MCP and browser tools are disabled by default.
- When enabled, bearer authentication is the default; Cloudflare Access is supported. Anonymous mode requires an explicit configuration choice.
- MCP and browser REST routes share authorization.
- Session IDs are opaque UUIDs; creation is serialized and capped at three active Browser Run sessions reported for the account.
- At most ten tabs; internal bodies 64 KiB; REST bodies 16 KiB; snapshots 20,000 characters; screenshots 5 MB; bounded operation timeouts.
- No page content, cookies, credentials, screenshots or submitted values are persisted or logged.
- Browser outbound access is not network isolation. Use synthetic data and avoid personal accounts or sensitive information.

## Verification

Credential-free CI tests contracts and performs an integrated Worker dry-run. The trusted Preview workflow deploys the prospective merge artifact to an isolated PR Worker with MCP and Browser bindings, then runs `platform/mcp/scripts/smoke-test.mjs` against that deployed endpoint. The acceptance suite checks tool discovery, stable tab list/open/select/close behavior across reconnects, two concurrent isolated sessions, reset isolation, bidirectional REST/MCP state sharing, back navigation, PNG screenshot validity and cleanup. A type-check or dry-run is not live browser verification. Browser Run provider quotas may still reject acquisition with HTTP 429; record that as an upstream capacity blocker, not as a passed acceptance test or proof of the application session cap. ChatGPT-side acceptance additionally confirms that the connected MCP client can execute the same operations against the Preview endpoint.

## Production

The Production Worker has MCP disabled by default. Production exposure requires deliberate configuration and authentication. No second Worker is introduced.


## Stable tab indexing

Browser Run's CDP target enumeration is not a durable ordering contract across reconnects. The browser-session Durable Object assigns each page an opaque symbol-keyed marker (reinstalled on each document by a page init script) and persists the ordered marker IDs. MCP and REST tab indexes are resolved from this stored order. Never expose or persist page content as a tab identifier.


## Browser Run rate limits and cleanup

Browser Run applies plan-specific creation rate limits independently of the application's three-active-session cap. The standalone acceptance script defaults to a 20-second gap between new acquisitions (including reset) to fit the documented Workers Free limit; override only when the account plan allows a faster rate. Session close waits for Browser Run's asynchronous `closing` state to resolve before the Durable Object clears its session record, preventing a reported close from being mistaken for a confirmed provider release.
