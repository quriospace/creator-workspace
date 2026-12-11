# Architecture Decision: Remove Interactive Browser Execution from Kit

## Decision

Kit should not implement or own interactive browser execution.

ChatGPT should use its connected Cloudflare integration for Cloudflare Browser Run session lifecycle and use a separately hosted, isolated Chrome DevTools MCP integration for browser operations, provided the selected hosting/transport is supported by ChatGPT.

Kit's responsibility is limited to project-owned MCP infrastructure and project guidance/documentation that explains how to use the available integrations effectively, including Browser Run quotas, inactivity expiry, concurrency constraints, safe reuse and cleanup practices.

This answers the product question: **we do not need a Kit-owned interactive browser execution capability.** Browser interaction is an external agent capability, not a Kit project/runtime capability.

This is an architectural direction and migration plan. It does not claim that a particular ChatGPT account already has the required Cloudflare or DevTools MCP connections configured. Verify the actual supported integrations and permissions before implementation or live testing.

## Why

The previous approach made Kit responsible for infrastructure that ChatGPT and external providers can already supply:
- Creating and managing Cloudflare Browser Run sessions.
- Maintaining browser session state and active-session accounting.
- Implementing browser operations or exposing a second browser-operation API.
- Coordinating browser execution workflows and session reuse.
- Hosting or proxying a browser execution engine inside the Kit Worker.

This creates provider coupling, additional APIs and Durable Objects, more security and quota handling, and an orchestration layer that duplicates decisions ChatGPT can make dynamically.

There is no guarantee that a Kit-managed workflow can maximize a provider's inactivity window. ChatGPT can make context-aware decisions about when to create, reuse and close sessions, while Cloudflare remains authoritative for actual session expiry and quota enforcement.

The Kit Worker should not become a browser proxy or browser-session control plane.

## Target responsibility boundaries

### ChatGPT

- Uses the Cloudflare integration directly for Browser Run session creation, inspection/listing and closure, subject to the tools and permissions actually available in the connected integration.
- Uses the separate Chrome DevTools MCP integration for navigation, page inspection, interaction, tabs and screenshots.
- Decides when to create a session, reuse it, close it, or recover after expiry.
- Reads Kit's browser usage guidance and follows provider constraints.
- Never assumes a session is still alive merely because it was previously created.
- Does not ask Kit to orchestrate browser workflows.

### Cloudflare

- Owns Browser Run session creation, provider identifiers, CDP connectivity, quotas, concurrency enforcement and inactivity expiry.
- Is the source of truth for whether a browser session exists and is usable.
- Enforces the configured keep-alive/inactivity behavior. The exact allowed values and defaults must be checked against current official documentation; do not hardcode assumptions from earlier experiments.

### Isolated Chrome DevTools MCP provider

- Runs the official Chrome DevTools MCP implementation outside the Kit Worker.
- Attaches to a Browser Run session using its CDP endpoint and required authentication.
- Exposes browser-operation tools through a ChatGPT-supported MCP connection/transport.
- Does not own Browser Run session lifecycle or project business logic.
- Can be replaced by another supported browser-operation provider without changing Kit's project runtime.

The hosting platform (for example Render) is an implementation choice for this isolated provider, not a Kit dependency. If the official DevTools MCP transport cannot be connected directly by ChatGPT, any required transport bridge must live with the separately hosted provider, not inside Kit. Verify transport compatibility before choosing the deployment design; do not assume stdio can be consumed as a remote MCP endpoint without an adapter.

### Kit

- Provides the generic project MCP runtime described in the separate developer brief.
- Keeps project-specific browser guidance/documentation in the project's repository where relevant.
- May document how ChatGPT should use its available Cloudflare and DevTools integrations.
- Documents operational constraints, quotas, expiry, concurrency, session reuse, recovery and cleanup, using current provider documentation.
- Does not create, inspect, renew, list or close Browser Run sessions on ChatGPT's behalf.
- Does not host DevTools MCP or proxy CDP traffic.
- Does not own browser session state or browser workflow state.

## Target topology

```text
                         ChatGPT
                    /       |       \
                   /        |        \
          Kit MCP       Cloudflare    DevTools MCP
        project tools    integration   integration
             |               |             |
             |          Browser Run <------+
             |
       Kit Worker
       project artifacts
       + generic Kit capabilities

Separate DevTools MCP hosting (e.g. Render) is outside Kit.
```

The DevTools MCP connection attaches to the browser session ChatGPT created through Cloudflare. The exact mechanism for supplying the dynamic CDP endpoint to DevTools MCP must be validated with the supported ChatGPT integration and the chosen hosting transport. Do not solve this by reintroducing browser orchestration into Kit.

## What to remove or avoid in Kit

The final target should not contain Kit-owned interactive browser infrastructure, including:
- Browser Run create/status/list/close APIs or MCP tools.
- Browser-session Durable Objects, directories, locks, active-session accounting or cleanup schedulers.
- Browser provider contracts and Cloudflare Browser Run provider adapters used solely by Kit's interactive browser feature.
- Kit browser-operation tools for navigation, clicking, screenshots, tab management, snapshots or page interaction.
- Project browser bootstrap APIs that exist only to initialize Kit-managed interactive sessions.
- CDP endpoint construction, CDP authentication or browser connection proxying in Kit.
- Browser-specific Preview secrets, bindings, configuration flags, provider switches and acceptance flows.
- Browser-specific local CLIs/launchers whose only purpose is to operate Kit-managed sessions.
- Browser workflow/task orchestration or browser session persistence in Kit.

Do not remove unrelated browser testing infrastructure. GitHub Actions may continue to use local Playwright/Chromium for deterministic UI tests and Preview smoke tests. Developer browser-verification tooling may remain if it is clearly separate from the deployed Kit runtime and is still useful.

Do not remove the generic Kit MCP runtime or generic project/capability tool contracts. Those are central to Kit's purpose and are not browser-specific.

## What to keep in Kit

Keep only:
- Generic MCP protocol, project tool discovery, dispatch, authorization and isolation.
- Existing generic Kit capabilities that projects explicitly depend on.
- Project-owned browser instructions or reference documentation, if a project actually needs browser assistance.
- Platform documentation explaining how to use Cloudflare and the separately connected DevTools MCP.
- Automated local Playwright test infrastructure used by CI.

Documentation should explain:
- Which connected integration owns session lifecycle versus browser operations.
- How to reuse an existing live session rather than create one per tool call.
- How to avoid unnecessary idle sessions and close them when finished.
- How to recognize expiry, quota exhaustion, concurrency limits and transient provider errors.
- How to recover by creating a new session when appropriate.
- That provider status is authoritative and session IDs/endpoints are not proof of liveness.
- That keep-alive is an inactivity policy, not a promise of a fixed total session lifetime.
- How to avoid sensitive data and excessive resource consumption.
- That exact provider limits/defaults must be checked against current official docs.

Instructions are guidance, not enforcement. Hard security and quota limits remain enforced by Cloudflare and provider permissions, not by prompt text or Kit's documentation.

## PR #16 and PR #27 simplification plan

Both PRs are currently open against `main` and overlap in browser infrastructure. Neither should be merged as-is under this direction.

### PR #16 — workspace MCP gateway plus persistent browser capability

PR #16 currently combines:
- A generic workspace MCP gateway and protocol-neutral tool-provider adapter.
- Platform/project/capability tool integration.
- A Kit-owned Browser Run session capability with Durable Objects.
- Browser operations and shared REST/MCP browser session state.
- Project browser bootstraps.
- Browser-specific Preview configuration and live smoke flows.
- Historical self-hosted Playwright provider removal.

Plan:
1. Preserve and review the generic MCP gateway, transport, tool-provider contract, project/capability tool aggregation, access control and tests as candidate foundations for the generic Kit MCP runtime.
2. Decouple those generic pieces from the browser provider and browser-specific tool registration.
3. Retain only generic MCP infrastructure that satisfies the project-owned tool contract and isolation requirements in the generic MCP migration brief.
4. Remove the Kit-owned browser session capability, browser operations, Browser Run Durable Objects, browser REST routes, browser bootstraps, browser-specific config and live browser smoke dependencies.
5. Do not preserve browser-specific APIs merely because they already exist in this PR.
6. Reconcile the PR as a focused generic MCP infrastructure change, or close it and create a replacement PR if its history/scope makes clean separation safer.

### PR #27 — Kit-owned Browser Run session lifecycle for external DevTools MCP

PR #27 currently adds:
- A Kit REST API for browser session create/status/close.
- A Durable Object session directory and one-active-session accounting.
- Cloudflare Browser Run provider integration and CDP endpoint metadata.
- A local session CLI and Chrome DevTools MCP launcher.
- Preview-specific browser-session configuration and secrets.

Plan:
1. Do not carry the Kit Browser Run lifecycle API or Durable Object into the target architecture.
2. Remove Kit session lifecycle, provider reconciliation, active-session limits, CDP endpoint construction and browser-specific Preview configuration.
3. Do not preserve a local launcher/CLI in Kit if it only exists to consume Kit-created sessions.
4. Keep the official Chrome DevTools MCP as an independently hosted external integration, with its connection/transport adapter outside Kit if required.
5. Replace implementation-oriented browser documentation with concise integration guidance and current provider-limit references.
6. Close/retire PR #27 once any useful non-browser-independent work has been accounted for. Do not merge it as-is.

### Ordering and coordination

1. First agree and implement the generic Kit MCP runtime/project tool contract. Reuse generic pieces from PR #16 only after code-level review.
2. Migrate existing project operations into their owning versioned project artifacts without adding operations.
3. Once the generic MCP path works, remove the browser-specific Kit code/configuration from the relevant branch/PRs.
4. Update PR descriptions and checklists to match actual scope. Keep PR #16 and #27 history intact; do not force-push, rewrite shared history or merge without explicit approval.
5. Do not perform live Browser Run operations as part of code validation. Validate the external integrations separately and only with explicit authorization.

## Verification and acceptance criteria

- ChatGPT can manage Browser Run sessions through the connected Cloudflare integration without Kit browser-session tools.
- ChatGPT can use the separately connected DevTools MCP to operate on the session created through Cloudflare.
- The DevTools MCP connection mechanism supports the dynamic CDP endpoint needed for a newly created session; this must be demonstrated, not assumed.
- Kit exposes no Browser Run lifecycle API, browser-session Durable Object, browser-operation MCP tools or CDP proxy.
- Kit still exposes its generic project MCP tools and executes project-owned handlers from versioned artifacts.
- Existing CI browser tests continue to run without acquiring real Browser Run sessions.
- Browser guidance accurately documents provider constraints and avoids claiming that instructions can enforce provider limits.
- PR #16 and PR #27 are either narrowed/replaced/retired consistently with this decision, with no merge or destructive history operation without explicit approval.

## Open questions to verify, not guess

- Which Cloudflare tools are actually available through the user's connected ChatGPT integration, including session list/status/close and required account permissions?
- Which ChatGPT-supported MCP transport can host the official Chrome DevTools MCP? If the official package is stdio-only, what separately hosted bridge is required?
- Can the external DevTools MCP attachment be created or switched dynamically after ChatGPT creates a Browser Run session?
- What are the current Browser Run keep-alive bounds/defaults, concurrency quotas, account limits and expiry semantics?
- How should ChatGPT pass the provider session ID, CDP endpoint and authorization to the isolated DevTools MCP without exposing secrets in conversation history?

Record evidence and limitations in the PR and documentation. Do not implement speculative Kit infrastructure to paper over an unverified external integration constraint.
