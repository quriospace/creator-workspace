# Browser execution

Browser execution is a platform capability exposed through the workspace MCP gateway and versioned REST API. Cloudflare Browser Run is the sole execution provider.

## Session architecture

- The browser directory Durable Object creates opaque application session IDs, serializes creation, tracks active sessions and enforces the application session cap.
- Each session Durable Object coordinates provider lifecycle, serializes operations, maintains tab metadata and shares state between REST and MCP.
- Application session IDs are independent of Cloudflare-generated browser handles.
- The shared operation layer implements navigation, page interaction, snapshots, screenshots and tab management without depending on the provider SDK.
- Browser sessions are bounded by an inactivity keep-alive. Reuse a session for a coherent task and explicitly close it when finished.

## Ownership and security

Session ownership is currently scoped to the workspace deployment and its configured API authentication principal. Session IDs are unguessable capability handles, not per-end-user authorization. Before making this Worker multi-user, bind a verified principal/tenant ID to every session and enforce it in both REST and MCP adapters.

Navigation accepts HTTP and HTTPS URLs, but URL validation is not an SSRF firewall. Apply appropriate outbound network controls to prevent access to loopback, private, link-local and cloud metadata destinations. Do not expose browser sessions without authentication in persistent or Production environments.

## Provider and testing policy

Cloudflare Browser Run is the only supported execution provider; there is no separately hosted browser service or provider-selection setting. The retired optional remote Playwright MCP Worker exposed additional upstream Playwright MCP testing and coordinate-based vision tools. Those tools are not part of the consolidated kit-owned browser API and are intentionally not represented as equivalent capabilities. The replacement retains the browser workflows needed by this platform (sessions, navigation, interaction, tabs, snapshots and screenshots); test generation and coordinate-driven vision are retired with the separate service. Reintroducing either is a separate product-scope decision, not an implicit guarantee of this consolidation.

Automated browser tests and deployed Preview UI smoke tests run on GitHub-hosted runners using local Playwright/Chromium or fake browser contexts. They must not create Browser Run sessions. Browser Run usage is reserved for live ChatGPT-driven sessions through MCP.

Projects may export optional browser bootstraps from their server module. Bootstraps establish application state before interactive work; they are not tests. MCP lists available bootstraps and can execute a selected bootstrap during session creation. Failed setup closes the newly created session.
