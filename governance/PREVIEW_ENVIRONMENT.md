# PR Preview environment

A `/preview` request builds the exact prospective merge commit, builds every registered project and its pinned capability dependency graph, assembles the application runtime, deploys it with trusted configuration, and runs deployed UI smoke tests. Preview is the general-purpose pre-merge integration environment for project UI, project APIs, capability routes, assets and integrations. The official Cloudflare Playwright MCP endpoint is included in every Preview for ChatGPT integration.

## Hosting and source isolation

- Each PR receives its own Cloudflare Worker Preview deployment (`pr-<number>`) and stable Preview URL.
- Preview builds the prospective PR merge commit and every registered project, independently of Production portfolio selection.
- The build consumes PR source, but the credentialed deploy job checks out trusted `main` configuration. PR-controlled code never receives the Cloudflare API token.
- Preview uses Development Supabase public build variables. Never map Production Supabase values or Production-only credentials into Preview.
- Production configuration and its Worker entrypoint remain independent.

## Resource isolation

- Preview-specific runtime variables and bindings are declared in the checked-in `wrangler.preview.jsonc`. It is the static, declarative source of truth; no script generates or post-processes Wrangler configuration.
- The Production `wrangler.jsonc` remains free of Preview-only bindings. Durable Object class migrations and Preview bindings are declared in the Preview config so Cloudflare provisions isolated Preview namespaces.
- Preview AI is enabled by default for every PR. The Preview URL and AI endpoint are public and currently have no rate limiting or authentication. Supervise demos, use invented/non-personal educational content, and monitor account usage.
- CI builds the Preview Worker, then verifies MCP initialize and `tools/list` over both supported transports. The discovery smoke test does not invoke browser tools or navigate to a page. Deployed UI smoke tests also make ordinary Worker requests.

## Current integrations

### Supabase

The client build receives `DEVELOPMENT_VITE_SUPABASE_URL`, `DEVELOPMENT_VITE_SUPABASE_PUBLISHABLE_KEY` and `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY`. These are Development/public client values, not Production credentials. Project-specific RLS and CAPTCHA configuration remains the responsibility of the Development Supabase project.

### Workers AI (`ai` capability)

The trusted Preview config declares the Workers AI binding and `AI_ENABLED=true` in Preview-scoped configuration. The model is selected by trusted configuration. No rate-limiter binding or namespace is configured. The capability returns unavailable if the Workers AI binding is missing.

Production configuration is independent and remains `AI_ENABLED=false`.

### Cloudflare Playwright MCP

Every deployed Preview uses `src/preview-worker.ts`, which exposes the official Cloudflare `@cloudflare/playwright-mcp` agent over Streamable HTTP `/mcp` and legacy SSE `/sse` (with `/sse/message` for client messages). Cloudflare Playground's package documentation specifies `/sse`; Workbench uses `/mcp`.

- The wrapper delegates every non-MCP request to the standard application Worker, preserving its `/api/*` handlers and static asset serving. Wrangler routes both `/mcp*` and `/sse*` to the Worker before static assets.
- The trusted static `wrangler.preview.jsonc` declares the Cloudflare `BROWSER` binding, the `WorkspaceMCP` Durable Object binding, `MCP_ENABLED=true`, anonymous Preview mode and the required `no_websocket_standard_binary_type` compatibility flag.
- The pinned Preview build dependencies are `@cloudflare/playwright-mcp@0.0.6`, `agents@0.0.109`, `zod@3.25.76` and `zod-to-json-schema@3.25.2`. The Zod pin is required because Microsoft Playwright MCP constructs tool schemas with the default `zod` import, while `zod-to-json-schema` consumes the Zod v3 schema representation. An unconstrained install can resolve Zod v4 and produce tool input schemas without the required root `type: "object"`. `scripts/check-preview-mcp-schema-deps.mjs` guards this compatibility before Worker bundling. Production configuration and the Production Worker entrypoint remain unchanged.
- Cloudflare owns Browser Run acquisition, provider session identifiers, quotas and inactivity expiry. The official Playwright MCP package owns browser tools. Kit adds no browser-operation implementation, session API, session directory, accounting, keep-alive, retry or recovery logic.
- ChatGPT is the primary client. The endpoint is anonymous; use only synthetic, disposable, non-sensitive content. Do not connect personal accounts or enter credentials.
- `/mcp/health` is a readiness response, not proof of MCP initialization, tool discovery, browser acquisition, session reuse or recovery.

The official factory creates a connection promise at module scope. Source inspection has not established whether that starts Browser Run acquisition during Worker module initialization. Until the supervised experiment answers this, do not assume deployment, cold starts, health checks, ordinary application requests or UI smoke tests are quota-neutral. No live Browser Run experiment is performed by CI.

## Adding another capability integration

When a capability needs a platform binding or secret, extend the trusted Preview config and its tests in the same change as the capability integration. Document required Actions variable/secret names, resource ownership, least-privilege scope, Preview-only resource identifier, availability behaviour, cost/abuse limits and cleanup procedure. Keep the binding name expected by the capability contract stable. Do not let PR manifests or PR scripts select arbitrary Cloudflare resources or inject arbitrary Wrangler configuration.

Capabilities that need no external binding are automatically composed and tested with the prospective PR source. Every registered project is built and included in Preview regardless of Production portfolio selection.

## Developer flow

1. Open/update a PR and wait for GitHub to calculate a clean prospective merge commit.
2. Comment `/preview`. The workflow builds the Preview Worker and deploys using the trusted static Preview config.
3. Open the PR-specific Preview URL and verify the project UI, health/API routes, capabilities and assets using synthetic, disposable data.
4. Connect Workbench/ChatGPT to the Preview `/mcp` endpoint, or Cloudflare Playground to `/sse`, when MCP verification is required. The CI discovery smoke test only initializes and lists tools; it does not invoke browser tools. Use only disposable content for any later browser operation.
5. Verify capability status and feature flows relevant to the PR. AI status should report available when Cloudflare accepts the trusted Preview Workers AI binding.
6. The result is tied to the exact PR head and prospective merge SHA. Close the PR to trigger managed Preview cleanup.

Local Playwright E2E retains Preview project composition but selects the standard application Worker because local Wrangler does not provide Cloudflare's remote Browser binding. The deployed Preview uses the MCP-enabled Worker.
