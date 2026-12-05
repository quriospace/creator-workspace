# Remote browser service

This directory contains an optional, separately deployed browser service. The kit owns MCP tools, REST API, session identity, reconnection and lifecycle. Cloudflare Browser Run supplies Chromium.

## Architecture

- **Dedicated Worker:** derived as `<cloudflare_worker_prefix>-playwright-mcp` from `kit/manifest.json`.
- **Browser engine:** pinned `@cloudflare/playwright` connects to Cloudflare Browser Run.
- **Durable session:** a directory Durable Object serializes session creation and caps the service at three active sessions. A per-session Durable Object stores the Browser Run session ID and selected tab index.
- **Persistent reuse:** each request reconnects with `connect(binding, { sessionId, persistent: true })`. Closing that Playwright connection disconnects the client without closing the Browser Run session. Explicit session close releases the provider session.
- **Interfaces:** MCP Streamable HTTP at `/mcp`; versioned JSON API under `/api/v1`.
- **Shared controller:** MCP and REST call the same per-session operations. A session created through MCP can be navigated through REST and inspected again through MCP.

Worker isolates are request-driven. Durable Objects preserve the session identifier and coordinate calls; they do not keep a JavaScript process or Chromium alive forever. Browser Run sessions expire after inactivity according to the configured keep-alive window and provider limits.

## MCP tools

`browser_session_create`, `browser_session_status`, `browser_session_reset`, `browser_session_close`, `browser_tabs_list`, `browser_tab_open`, `browser_tab_select`, `browser_tab_close`, `browser_navigate`, `browser_navigate_back`, `browser_reload`, `browser_snapshot`, `browser_screenshot`, `browser_click`, `browser_type`, `browser_press_key`, `browser_select_option`, and `browser_wait_for`.

Every page operation accepts an optional zero-based `pageIndex`; otherwise it uses the selected tab. Tab indexes reflect the current `BrowserContext.pages()` order and may change after a tab is closed. Arbitrary JavaScript evaluation is not exposed.

## REST API

All routes use the same authentication as `/mcp`.

| Method | Route | Purpose |
|---|---|---|
| `POST` | `/api/v1/sessions` | Create a session |
| `GET` | `/api/v1/sessions/{sessionId}` | Read session status |
| `DELETE` | `/api/v1/sessions/{sessionId}` | Close a session |
| `POST` | `/api/v1/sessions/{sessionId}/reset` | Replace the browser session |
| `GET` | `/api/v1/sessions/{sessionId}/tabs` | List tabs |
| `POST` | `/api/v1/sessions/{sessionId}/tabs` | Open a tab; optional JSON `{ "url": "https://example.com" }` |
| `POST` | `/api/v1/sessions/{sessionId}/tabs/{pageIndex}/select` | Select a tab |
| `DELETE` | `/api/v1/sessions/{sessionId}/tabs/{pageIndex}` | Close a tab |
| `POST` | `/api/v1/sessions/{sessionId}/navigate` | Navigate; JSON `{ "url": "https://example.com" }` |
| `POST` | `/api/v1/sessions/{sessionId}/back` | Navigate back |
| `POST` | `/api/v1/sessions/{sessionId}/reload` | Reload |
| `GET` | `/api/v1/sessions/{sessionId}/snapshot` | Read page snapshot |
| `GET` | `/api/v1/sessions/{sessionId}/screenshot` | Get PNG data in a JSON base64 envelope |
| `POST` | `/api/v1/sessions/{sessionId}/click` | Click; JSON `{ "selector": "button" }` |
| `POST` | `/api/v1/sessions/{sessionId}/type` | Fill; JSON `{ "selector": "input", "text": "value" }` |
| `POST` | `/api/v1/sessions/{sessionId}/press` | Press; JSON `{ "key": "Enter" }` |
| `POST` | `/api/v1/sessions/{sessionId}/select-option` | Select; JSON `{ "selector": "select", "value": "option-value" }` |
| `POST` | `/api/v1/sessions/{sessionId}/wait` | Wait; JSON `{ "selector": "#ready", "timeoutMs": 5000 }` |

## Configuration and deployment

The deployment workflow supports authentication modes `none`, `bearer`, and `access`; browser tools are disabled by default. Anonymous browser access remains an explicit choice and exposes both MCP and REST controls publicly. Prefer bearer or Access authentication for shared endpoints.

Bearer mode uses the GitHub Actions secret `REMOTE_BROWSER_BEARER_TOKEN` (at least 32 characters). Access mode uses `REMOTE_BROWSER_ACCESS_TEAM_DOMAIN`, `REMOTE_BROWSER_ACCESS_POLICY_AUD`, and `REMOTE_BROWSER_ACCESS_ALLOWED_EMAIL`. Deployment also requires `REMOTE_BROWSER_CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`; the endpoint smoke test uses `CLOUDFLARE_WORKERS_DEV_SUBDOMAIN`. Never put tokens in repository variables, source files or chat messages.

## Resource and security boundaries

- At most three active Browser Run sessions are allowed. The cap is deliberately conservative and counts active sessions reported for the Cloudflare account, including sessions created elsewhere on that account.
- New sessions request a 10-minute inactivity keep-alive. This is not a maximum total session duration. Provider quotas and charges still apply.
- Tabs are capped at ten per session; request bodies at 64 KiB; page text snapshots at 20,000 characters; screenshots at 5 MB; browser operations have bounded timeouts.
- Only HTTP and HTTPS navigation is accepted. This is input validation, not network isolation.
- No page contents, cookies, credentials, screenshots or submitted values are persisted or logged.
- Session IDs are opaque UUIDs. Keep them private and close sessions when finished.
- The browser has outbound network access. Do not use personal accounts, real credentials or sensitive data in browser sessions.
- Authentication is not a network isolation boundary. Do not expose anonymous browser mode as a general-purpose public service.

## Verification

Credential-free CI runs TypeScript checks, unit tests for session IDs/URL protocols/page indexes/input bounds/authentication/configuration, and a Wrangler dry-run. The manual deployment smoke test discovers the kit-owned MCP tools, creates a session through MCP, navigates to example.com, reads the same session through REST, navigates to example.org through REST, reads it through MCP, verifies screenshot PNG bytes, closes through REST, and checks that the session is no longer active.

## Compatibility

- `@cloudflare/playwright` is pinned to `1.3.0`. It exposes `acquire()` and `connect()` for explicit Browser Run acquisition and reconnection. Closing a connected Playwright browser disconnects the client while preserving the remote session.
- `agents` remains for the MCP Durable Object transport (`McpAgent`); the third-party `@cloudflare/playwright-mcp` adapter is no longer used.
- Browser Run plan limits, idle expiry and pricing can change. Review current account limits before increasing session capacity or keep-alive.
