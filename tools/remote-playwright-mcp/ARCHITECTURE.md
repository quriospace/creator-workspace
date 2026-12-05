# Persistent browser service

## Goal

Replace the opaque third-party Playwright MCP adapter with a kit-owned browser service. MCP and ordinary HTTP clients must operate on the same durable browser session, with explicit session identity, reconnect, lifecycle and a shared operation contract.

Cloudflare Browser Run remains the browser engine in this iteration. Owning the service control plane does not remove Browser Run quotas, idle expiry or usage charges.

## Architecture

```text
MCP clients                         HTTP/API clients
    |                                      |
    +--------------- Worker --------------+
                    |
          Authentication + routing
                    |
       BrowserSessionDirectoryDO
       - serializes session creation
       - caps account active sessions
                    |
          BrowserSessionDO per session
          - Browser Run session ID
          - selected page index
          - serialized browser operations
                    |
       @cloudflare/playwright 1.3.0
       acquire() / connect()
                    |
             Browser Run / Chromium
```

The existing dedicated Worker remains the deployment boundary. It exposes MCP Streamable HTTP at `/mcp` and a versioned REST surface under `/api/v1`. The portfolio Worker, projects and application APIs are not changed.

The kit owns the MCP tool definitions, REST routes, session identifiers, session lifecycle, per-session coordination, validation and error mapping. `@cloudflare/playwright` provides Playwright operations against Browser Run; it does not define the MCP tool contract.

## Session lifecycle

- The directory Durable Object serializes session creation and enforces a conservative cap of three active Browser Run sessions reported for the Cloudflare account.
- Each session receives an opaque UUID, used as the name of its `BrowserSessionDO`.
- `BrowserSessionDO` acquires a Browser Run session with a 10-minute inactivity keep-alive and persists the provider session ID.
- Each operation reconnects with `connect(binding, { sessionId, persistent: true })`, uses the persistent context, then closes the Playwright connection. The Cloudflare Playwright package's session-management tests establish that closing a connected browser disconnects the client without closing the remote session.
- Explicit close calls the Browser Run binding's `closeSession` and clears Durable Object metadata. Reset closes the old browser and acquires a replacement.
- Session status checks the active Browser Run session list. If the provider has expired the browser independently, the stored identifier is cleared and status reports `expired`.
- Durable Objects preserve control-plane identity across Worker requests and hibernation. They do not keep a Worker isolate or Chromium process immortal. The 10-minute keep-alive is an inactivity window, not a maximum total session duration.

## Shared operation contract

Both adapters call the same per-session Durable Object operations.

- Session: create, status, reset, close.
- Tabs: list, open, select and close, addressed by current zero-based page index.
- Page: navigate, back, reload, snapshot and screenshot.
- Interaction: click, fill/type, press key, select option and wait for a selector or text.

Arbitrary JavaScript evaluation is not exposed. Console/network diagnostics are deferred rather than represented as implemented features. Tab indexes follow Playwright's current context page order and can change after a tab is closed.

## Resource and security controls

- Browser tools are disabled by default. Bearer and Cloudflare Access authentication are supported and checked before both MCP and REST routing. Anonymous mode remains an explicit deployment choice.
- Session IDs are opaque UUIDs. Session creation is serialized and capped at three active account sessions.
- At most ten tabs are opened per session. Internal operation bodies are capped at 64 KiB; REST request bodies at 16 KiB; page snapshots at 20,000 characters; screenshots at 5 MB.
- Navigation accepts HTTP and HTTPS only. This is input validation, not a network isolation boundary.
- Browser operations have bounded timeouts. Calls within a session are serialized to avoid concurrent page/tab races.
- The service does not persist or log page content, cookies, credentials, screenshots or submitted form values. Durable storage contains only the Browser Run session ID and selected page index.
- The browser has outbound network access. Authentication is not a network isolation boundary; use synthetic data and avoid signing into personal accounts.
- Browser Run quotas, idle expiry and billing remain provider-controlled. No background heartbeat is used to evade inactivity or usage limits.

## Validation

Credential-free CI covers:
- TypeScript and generated Wrangler binding checks.
- Existing bearer and Access authentication tests.
- Runtime configuration tests.
- Unit tests for session UUIDs, HTTP(S)-only URLs, bounded page indexes and bounded string inputs.
- Wrangler Worker dry-run and the existing workspace validation-scope selection.

The manual post-deployment smoke test is the live integration check. It discovers the kit-owned MCP tools, creates a session through MCP, navigates to example.com, reads the same page through REST, navigates to example.org through REST, reads the changed page through MCP, verifies screenshot PNG bytes, closes the session through REST and confirms closure through MCP. This cross-interface check is intentionally separate from PR CI and runs only when the deployment workflow is manually dispatched from main.

## Scope boundaries

This change replaces only the optional remote browser service implementation, its isolated dependencies/configuration, deployment smoke test, validation and documentation. It does not change the portfolio Worker, projects, capabilities, production deployment or Browser Run account settings. It does not build a self-hosted Chromium container in this iteration.

## Implementation checklist

- [x] Confirm and pin the Cloudflare Playwright acquire/connect API.
- [x] Add the durable session directory and per-session controller.
- [x] Implement Browser Run acquire, reconnect, expiry detection, reset and close.
- [x] Implement shared typed page/tab operations for MCP and REST.
- [x] Replace the third-party Playwright MCP adapter with kit-owned MCP tools.
- [x] Add versioned REST endpoints over the same session controller.
- [x] Enforce authentication, body/output limits, per-session serialization and safe persistence boundaries.
- [x] Add focused validation tests and a live cross-interface MCP/REST smoke test.
- [x] Update isolated Wrangler bindings and Durable Object migrations.
- [x] Update service and governance documentation.
- [x] Run credential-free PR validation (GitHub Actions run #47570782606: scope, MCP and required jobs passed; unrelated validation groups were correctly skipped).
- [x] Record the validation result and leave the PR open for review.
- [ ] Run the live MCP/REST browser smoke test after an explicitly approved deployment; it is not part of PR CI.
