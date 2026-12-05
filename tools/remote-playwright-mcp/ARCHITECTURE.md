# Persistent browser service design

## Goal

Replace the opaque `@cloudflare/playwright-mcp` adapter with a kit-owned browser service whose browser lifecycle and API surface are explicit. MCP and ordinary HTTP clients must operate on the same durable browser session rather than each invocation implicitly creating an unrelated session.

The browser engine remains Cloudflare Browser Run for this iteration. Owning the control plane does not remove Browser Run's quotas, idle expiry, or usage charges; it gives the kit control over session identity, reuse, concurrency, tool contracts, and observability.

## Current state and problem

The current Worker delegates its browser surface to `createMcpAgent(env.BROWSER, ...)`. The kit owns authentication and deployment, but not the browser tool implementation or session lifecycle. The post-deployment smoke test also asserted tool names that the deployed package did not expose, so it could not reliably validate the real contract.

The new service will own:
- Browser session creation, lookup, reconnection, reset and close.
- Durable session metadata and per-session request coordination.
- A typed browser-operation layer shared by MCP and REST.
- MCP tool definitions and versioned HTTP routes as separate adapters over that shared layer.
- Capability-level tests for session lifecycle, request validation, concurrency and error mapping.

## Proposed architecture

```text
MCP clients                         HTTP/API clients
    |                                      |
    +--------------- Worker --------------+
                    |
          Authentication + routing
                    |
          Session directory / router
                    |
          Durable Object per session
          - durable Browser Run session ID
          - lifecycle and expiry metadata
          - serialized browser operations
          - tab/page selection
          - bounded diagnostics
                    |
          Browser Run binding (BROWSER)
                    |
              Chromium session
```

The existing dedicated MCP Worker remains the deployment boundary. It exposes MCP at `/mcp` and a versioned REST surface under `/api/v1`. The portfolio Worker and project runtime are not changed.

A session ID is an opaque, high-entropy identifier. The directory maps it to a Durable Object; the DO persists the Browser Run session identifier and lifecycle metadata. Browser Run owns the Chromium process, while the DO owns the durable control-plane identity. Worker isolates are not treated as long-lived processes.

## Session lifecycle and limits

- `create` explicitly acquires a Browser Run session and persists its identifier.
- Subsequent MCP and REST operations address the same logical session and reconnect to that browser.
- Browser commands are serialized per session by default to prevent concurrent clients from racing the active tab or navigation state.
- `status` reports whether the remote browser session is still available, along with timestamps and known tabs where supported.
- `reset` closes/replaces the browser session; `close` explicitly releases it and clears durable metadata.
- A DO restart/hibernation must not lose the session identifier. If Browser Run has independently expired the browser, the service returns a clear expired-session error and allows an explicit reset/recreate.
- Browser Run currently supports a maximum 20-minute inactivity keep-alive. This is a reusable session across requests, not an immortal process. No background heartbeat will be used to disguise or evade provider quotas. Usage and plan limits remain provider-controlled.

## Shared operation contract

The internal controller is the single source of truth for both adapters. Initial operations:

- Session: create, status, reset, close.
- Tabs: list, open, select, close.
- Page: navigate, back, reload, snapshot, screenshot.
- Interaction: click, type, press key, select option, wait for text/selector/load state.
- Diagnostics: bounded console messages and network-request summaries.

Arbitrary JavaScript evaluation is intentionally not part of the initial public API. It expands the impact of a compromised or misconfigured endpoint and is not required for the initial browser validation workflow. It can be considered later behind a separately reviewed capability.

MCP tool names and JSON schemas will be authored by the kit and covered by contract tests; smoke tests will validate the actual published tool list and invoke representative operations instead of guessing third-party package names.

REST routes will use the same typed input/output schemas and controller methods. The initial REST surface will include session lifecycle and the core page/tab operations needed by external integrations. Responses will use stable JSON envelopes and consistent HTTP error codes.

## Security and resource controls

- Browser tools remain disabled by default.
- Bearer and Cloudflare Access authentication continue to be supported and are enforced before either MCP or REST routing.
- Anonymous mode remains an explicit deployment choice for controlled experiments, not the default.
- Session identifiers are unguessable and never derived from user-controlled labels.
- Apply request/body limits, operation timeouts, per-session serialization, bounded diagnostic output and conservative session limits.
- Do not log authorization headers, browser cookies, page contents, screenshots, or submitted form values.
- Do not persist page contents, credentials, cookies, or arbitrary browser storage in the DO. Persist only the Browser Run session ID and operational metadata required to reconnect.
- The service is a real browser with outbound network access. Authentication is not a network isolation boundary; callers must use synthetic test data and avoid signing into personal accounts.
- Closing/resetting a session must release the Browser Run resource. Failure paths must not silently orphan a newly acquired session.

## Validation strategy

CI must verify the contract without requiring live Browser Run credentials:
- Type-check the Worker and generated Wrangler bindings.
- Unit-test configuration, schemas, routing, authorization gates, error translation and session lifecycle with a fake browser provider.
- Test serialization and concurrent request behavior at the controller/DO boundary.
- Validate MCP tool discovery and invocation against the kit-owned tool definitions.
- Validate REST route methods, status codes, malformed input and shared-session behavior.
- Run Wrangler dry-run and the existing workspace validation selection.
- Keep live deployment/browser verification separate and manual; it must test the deployed MCP and REST endpoints against one created session and confirm reuse across separate requests.

## Scope boundaries

This change replaces only the optional remote browser service implementation, its isolated dependencies/configuration, deployment/smoke-test workflow, validation mapping and documentation. It does not change the portfolio Worker, projects, capabilities, application APIs, production deployment or Browser Run account settings. It does not build a self-hosted Chromium container in this iteration.

## Implementation checklist

- [ ] Confirm final dependency/API choices against current Cloudflare Browser Run and Agents SDK contracts.
- [ ] Add the durable session directory and per-session controller.
- [ ] Implement explicit Browser Run acquire/reconnect/close and expiry handling.
- [ ] Implement typed browser operations shared by MCP and REST.
- [ ] Replace the third-party Playwright MCP adapter with kit-owned MCP tools.
- [ ] Add versioned REST endpoints over the same session controller.
- [ ] Enforce auth, input/output limits, serialization and safe logging boundaries.
- [ ] Rewrite unit and contract tests, including fake-provider lifecycle and cross-adapter session reuse.
- [ ] Rewrite the live smoke test to verify the actual kit-owned MCP contract and REST interoperability.
- [ ] Update isolated Wrangler bindings, dependency scripts, deployment workflow and validation-scope rules.
- [ ] Update README, governance/session guidance and this design document with final architecture, setup, limits and verified results.
- [ ] Run all available CI checks; inspect resulting workflow runs and record any environment-only limitations.
- [ ] Consolidate implementation into one commit after the design-document bootstrap commit; leave the PR open for review.
