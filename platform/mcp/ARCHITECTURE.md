# Runtime and browser architecture

## Protocol-neutral runtime

`platform/runtime/contracts.ts` defines API routes, capability/project modules and JSON-schema-based `RuntimeToolProvider` contracts. It has no imports from MCP, Cloudflare Browser Run or Playwright. Capability and project modules can publish generic tools through `toolProvider`.

The MCP-specific adapter lives in `platform/mcp/src/runtime-tool-adapter.ts`; it translates generic runtime tools into MCP registrations. The MCP gateway can therefore consume runtime capabilities without making runtime contracts depend on MCP SDK types. Built-in platform administration tools remain an MCP-specific provider.

## Browser capability

`platform/browser` owns browser capability contracts, input validation, operation semantics and durable session coordination. Cloudflare Browser Run is the sole execution provider; only `providers/cloudflare.ts` imports `@cloudflare/playwright`.

The session Durable Object owns application session identity, provider handles, lifecycle, per-session serialization, tab metadata and state shared by REST and MCP. The directory Durable Object serializes creation, tracks active sessions and enforces the application session cap. Provider capacity errors remain distinct from the application cap. Directory reconciliation removes only sessions explicitly reported absent/expired; failed or unknown status probes preserve existing accounting. Normal operations do not trigger directory registration/status probes.

Session ownership is workspace-deployment scoped because the Worker currently uses a shared configured authentication principal. Random application session IDs are opaque capability handles, not per-end-user isolation. A multi-user deployment must bind verified principal/tenant IDs to sessions and enforce them in both REST and MCP adapters.

## Project bootstraps

Projects may export `browserBootstraps` from their server module. MCP discovery lists each project's bootstrap ID, description and input schema. Session creation optionally executes one bootstrap through a narrow browser-operation facade and closes the session if setup fails. Bootstrap code establishes state for interactive use; it is separate from automated tests.

## Security and validation

Browser navigation accepts HTTP/HTTPS but this does not prevent SSRF. Apply outbound network controls appropriate to the deployment.

GitHub Actions browser tests and deployed Preview UI smoke tests execute on GitHub-hosted runners using local Chromium or fake contexts; they do not acquire Browser Run sessions. Live Browser Run usage is reserved for ChatGPT-driven sessions. The previous optional remote Playwright MCP Worker also exposed Playwright test-generation and coordinate-based vision tools; those capabilities are intentionally retired with that separate service and are not claimed as equivalents of the consolidated kit browser tools.
