# Browser verification and Chrome DevTools MCP

Playwright remains a workspace development and automated-test tool. CI and deployed Preview UI smoke tests use local Playwright/Chromium on GitHub-hosted runners. They must not create Cloudflare Browser Run sessions.

For live ChatGPT-driven browser work, the Kit owns only the Cloudflare Browser Run session lifecycle. The official Chrome DevTools MCP connects directly to the provider's CDP endpoint and owns browser operations (navigation, tabs, inspection, interaction and screenshots). Do not add a second Playwright operation layer to the Kit Worker.

## Live workflow

1. Configure BROWSER_SESSION_API_TOKEN as a Worker secret and set BROWSER_SESSION_API_ENABLED=true on the intended non-production deployment.
2. Create one session with POST /api/v1/browser-sessions using Authorization: Bearer <BROWSER_SESSION_API_TOKEN>.
3. Record both IDs from the response. sessionId is the Kit application handle; providerSessionId is the Cloudflare Browser Run ID used in the CDP URL. Never interchange them.
4. Set CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN and BROWSER_PROVIDER_SESSION_ID for tools/chrome-devtools-mcp/launch.mjs. The token needs Browser Rendering Edit permission.
5. Connect the launcher through the existing local MCP/tunnel setup. Reuse the same session for the task.
6. Check status with GET /api/v1/browser-sessions/:sessionId and close with DELETE /api/v1/browser-sessions/:sessionId. The close API verifies provider-side release before reporting success.

The helper command is node tools/chrome-devtools-mcp/session.mjs create|status|close. It requires BROWSER_SESSION_API_URL and BROWSER_SESSION_API_TOKEN; status and close also require BROWSER_SESSION_ID. The Chrome DevTools launcher is node tools/chrome-devtools-mcp/launch.mjs.

## Quota and safety rules

Create sessions only for a ready-to-run live task, never during CI, MCP discovery or ordinary validation. The service allows one active session per deployment and defaults to a 10-minute Browser Run keep-alive. This is not a guaranteed total session duration; provider quotas and inactivity expiration still apply. If provider status is unavailable or ambiguous, do not create a replacement until the provider-side session history has been checked. Report provider status separately from the Kit's local session record.
