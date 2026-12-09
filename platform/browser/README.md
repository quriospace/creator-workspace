# Browser Run session service

The Kit owns Browser Run session lifecycle only. It does not attach to the browser, execute Playwright operations, or implement a second browser-control API.

## Responsibilities

- BrowserSessionDirectoryDO serializes allocation, reconciles provider status and enforces a one-session application cap.
- BrowserSessionDO creates, checks and closes one Cloudflare Browser Run session.
- The API returns both the Kit application sessionId and the actual Cloudflare providerSessionId.
- The response includes a CDP endpoint template. Replace {account_id} with the Cloudflare account ID.
- The official Chrome DevTools MCP connects directly to that CDP endpoint and owns navigation, inspection, interaction, tabs and screenshots.

The provider session ID is the identifier in the CDP URL. Never substitute the Kit application session ID.

## API

Set BROWSER_SESSION_API_ENABLED=true and configure the Worker secret BROWSER_SESSION_API_TOKEN. The API fails closed when disabled or when the secret is missing.

- POST /api/v1/browser-sessions — acquire one Browser Run session.
- GET /api/v1/browser-sessions/:sessionId — verify provider-side status.
- DELETE /api/v1/browser-sessions/:sessionId — close the provider session and verify the provider handle is gone.

Create returns sessionId, providerSessionId, startedAt, keepAliveMs and cdpEndpointTemplate. A successful close is not reported until the provider confirms the session handle is gone.

The default provider keep-alive is 10 minutes. This is an inactivity window, not a promise of a fixed session duration. Browser Run account quotas and provider limits still apply. The application cap is one active session to reduce accidental quota consumption.

## Attach Chrome DevTools MCP

The kit includes a small launcher that starts the official chrome-devtools-mcp package with the provider session ID and Cloudflare credentials:

- CLOUDFLARE_ACCOUNT_ID — 32-character account ID.
- CLOUDFLARE_API_TOKEN — token with Browser Rendering Edit permission.
- BROWSER_PROVIDER_SESSION_ID — the providerSessionId from the Kit API, not the Kit sessionId.

Copy .mcp.json.example to .mcp.json, configure the three values for the chrome-devtools server, and connect that stdio server through the existing tunnel client. The launcher passes the Authorization header as a JSON argument to Chrome DevTools MCP; keep the token local and never commit the real configuration.

To create, inspect or close a session, run node tools/chrome-devtools-mcp/session.mjs create|status|close with BROWSER_SESSION_API_URL, BROWSER_SESSION_API_TOKEN and (for status/close) BROWSER_SESSION_ID set. The create response is the source for the provider session ID.

## Quota discipline

Do not create sessions for CI, build validation, MCP discovery or ordinary unit tests. Create one session only when ready for a live task, reuse it for the complete task, and close it immediately afterward. If status is unknown because the provider cannot be reached, do not create a replacement until provider-side status has been checked.
