# Workspace MCP gateway

The existing workspace Worker optionally exposes MCP Streamable HTTP at `/mcp`. The gateway is provider-neutral: platform, projects, capabilities and integrations may register explicit tools. Browser Run is the first provider and is not a separate Worker.

## Enablement and authentication

MCP is disabled by default (`MCP_ENABLED=false`). Browser tools are independently disabled (`MCP_BROWSER_ENABLED=false`). Bearer authentication is the default when enabled. Configure `MCP_BEARER_TOKEN` as a Worker secret, or use Cloudflare Access with `MCP_ACCESS_TEAM_DOMAIN`, `MCP_ACCESS_POLICY_AUD` and `MCP_ACCESS_ALLOWED_EMAIL`. Anonymous mode requires explicit `MCP_AUTH_MODE=none` and should not be used for shared browser access.

The Preview workflow enables MCP/browser only on the isolated PR Worker and requires repository secret `MCP_PREVIEW_BEARER_TOKEN` (at least 32 characters). Application, MCP and REST endpoints share the same Preview Worker.

## Platform tools

- `workspace_health`: runtime and build-type health.
- `list_projects`: projects selected in this deployment.

## Browser provider tools

`browser_session_create`, `browser_session_status`, `browser_session_reset`, `browser_session_close`, `browser_tabs_list`, `browser_tab_open`, `browser_tab_select`, `browser_tab_close`, `browser_navigate`, `browser_navigate_back`, `browser_reload`, `browser_snapshot`, `browser_screenshot`, `browser_click`, `browser_type`, `browser_press_key`, `browser_select_option`, and `browser_wait_for`.

## REST

The browser provider's versioned REST endpoints under `/api/v1/sessions` share authorization and the session controller with MCP. They support session create/status/reset/close, tabs, navigation, snapshots, screenshots and bounded interactions.

## Provider and session contracts

Implement `McpToolProvider` from `src/contracts.ts` and expose it as `mcpToolProvider` on a project or capability module. Providers are registered only when their capability is active or project selected. Registration receives environment, build type, selected projects and service context.

MCP connection sessions, tool execution context and provider sessions are separate. Providers may be stateless or expose the optional `McpProviderSessionAdapter` (`create`, `get`, `close`) for provider-owned sessions; only stateful providers should allocate Durable Objects. Provider IDs and tool names must be unique. Do not expose an arbitrary HTTP proxy or arbitrary JavaScript execution as a generic tool.

## Limits and safety

Browser Run quotas, charges and idle expiry remain provider-controlled. Sessions use a bounded 10-minute inactivity keep-alive and a maximum of three active account sessions. At most ten tabs; internal bodies 64 KiB; REST bodies 16 KiB; snapshots 20,000 characters; screenshots 5 MB. HTTP/HTTPS navigation only. No page content, cookies, credentials, screenshots or submitted values are persisted or logged. Close sessions after use.

## Verification

Run `npm run mcp:test` for provider/session contract tests. The Preview workflow's trusted MCP smoke job verifies the endpoint and browser provider against Idea Garden. To verify from ChatGPT, configure an MCP client with the Preview endpoint and bearer credential, create a session, navigate to `/projects/idea-garden/`, inspect a snapshot/screenshot and close the session. Do not use real credentials or sensitive data.


## Stable browser tabs

Browser Run can enumerate the same live pages in a different order after a CDP reconnect. The browser-session Durable Object therefore assigns each page an opaque marker and persists the ordered marker IDs; public zero-based tab indexes are resolved against that stored order, not the transient `context.pages()` array. The trusted Preview smoke test exercises tab list/open/select/close across reconnects and two concurrently active isolated sessions.
