# PR Preview environment

A `/preview` request builds the exact prospective merge commit, builds every registered project and its pinned capability dependency graph, assembles the runtime, deploys it with trusted configuration, and runs deployed smoke tests. Preview is the pre-merge integration environment for project UI, project APIs, capability routes and integrations.

## Existing hosting isolation

- Each PR receives its own Cloudflare Worker Preview deployment (`pr-<number>`) and stable Preview URL.
- Preview builds the prospective merge commit and every registered project, independently of Production portfolio selection.
- The build consumes PR source, but the credentialed deploy job checks out trusted `main` configuration. PR-controlled code never receives the Cloudflare token.
- Preview uses Development Supabase public build variables. Never map Production Supabase values or Production-only credentials into Preview.

## Resource isolation

- Preview-specific runtime variables and bindings are declared under the generated Wrangler `previews` block. Worker Previews do not inherit top-level Production settings. The trusted generator is `scripts/create-preview-wrangler-config.mjs`; keep Production configuration independent.
- Durable Object class migrations remain top-level, while Preview Durable Object bindings belong under `previews.durable_objects.bindings`; Cloudflare provisions isolated Preview namespaces.
- Preview AI is enabled by default for every PR. The Preview URL and AI endpoint are public and currently have no rate limiting or authentication. Supervise demos, use invented/non-personal educational content, and monitor account usage.
- CI builds and smoke tests must not invoke inference, initialize MCP, acquire Browser Run sessions or mutate external user data.

## Current integrations

### Supabase

The client build receives `DEVELOPMENT_VITE_SUPABASE_URL`, `DEVELOPMENT_VITE_SUPABASE_PUBLISHABLE_KEY` and `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY`. These are Development/public client values, not Production credentials. Project-specific RLS and CAPTCHA configuration remains the responsibility of the Development Supabase project.

### Workers AI (`ai` capability)

The trusted Preview generator declares the Workers AI binding and `AI_ENABLED=true` in Preview-scoped configuration. The model is selected by trusted configuration. No rate-limiter binding or namespace is configured. The capability returns unavailable if the Workers AI binding is missing.

Production configuration is independent and remains `AI_ENABLED=false`.

### Official Cloudflare Playwright MCP

The trusted Preview generator exposes the official `@cloudflare/playwright-mcp` package through the existing Preview Worker at Streamable HTTP `/mcp`.

- Preview builds use `src/preview-worker.ts`; Production builds continue to use `src/worker.ts`. Browser MCP code and the Cloudflare Browser binding are not included in the Production Worker build.
- Cloudflare owns Browser Run acquisition, provider session identifiers, quotas and inactivity expiry. The official Playwright MCP package owns browser tools. Kit adds no browser-operation implementation, session API, session directory, accounting, keep-alive, retry or recovery logic.
- The Preview Worker exports the MCP Durable Object class `WorkspaceMCP`, bound as `MCP_OBJECT`, and uses the Preview-only `BROWSER` binding. The required `no_websocket_standard_binary_type` compatibility flag is Preview-scoped.
- `/mcp/health` is a readiness endpoint for deployment checks. Automated Preview acceptance must not send MCP initialize requests or invoke browser tools; those operations may acquire a real Browser Run session and consume account quota.
- MCP is anonymous in Preview and has no authentication. Use only synthetic, disposable, non-sensitive content. Do not connect personal accounts or enter credentials.
- Production configuration and Worker entrypoint remain unchanged.

The Preview deployment workflow uses trusted configuration from `main`. Changes to the trusted Preview generator/workflow in a PR do not take effect for that PR's `/preview` run until those changes have reached `main`. Do not work around this by executing PR-controlled deployment scripts with Cloudflare credentials.

A successful `/mcp/health` check proves that the Preview Worker route and required Preview bindings are present; it does not prove MCP initialization, tool discovery, browser acquisition, session reuse or recovery. Those require a separately authorized, supervised ChatGPT connection experiment. See `governance/BROWSER_EXECUTION_DIRECTION.md`.

## Adding another capability integration

When a capability needs a platform binding or secret, extend the trusted Preview config generator and its tests in the same change as the capability integration. Document required Actions variable/secret names, resource ownership, least-privilege scope, Preview-only resource identifier, availability behaviour, cost/abuse limits and cleanup procedure. Keep the binding name expected by the capability contract stable. Do not let PR manifests or PR scripts select arbitrary Cloudflare resources or inject arbitrary Wrangler configuration.

Capabilities that need no external binding are automatically composed and tested with the prospective PR source. Every registered project is built and included in Preview regardless of Production portfolio selection.

## Developer flow

1. Open/update a PR and wait for GitHub to calculate a clean prospective merge commit.
2. Ensure the trusted Preview generator/workflow changes have reached `main`, then comment `/preview` on the PR.
3. Open the existing PR-specific Preview URL posted by the workflow. Verify the project UI, health/API routes and `/mcp/health` readiness endpoint using only synthetic, disposable data.
4. Verify capability status and the feature flows relevant to that PR. AI status should report available when Cloudflare accepts the trusted Preview Workers AI binding.
5. Do not run MCP initialize requests or browser tools in CI. A live MCP/browser experiment requires explicit authorization because it may acquire a Browser Run session and consume account quota.
6. The result is tied to the exact PR head and prospective merge SHA. Close the PR to trigger managed Preview cleanup.


**Quota caveat:** the official MCP factory creates a connection promise at module scope. Whether that alone starts Browser Run acquisition is unresolved. The automated readiness check does not send MCP initialize requests or browser tool calls, but this does not prove that loading the Worker is quota-neutral. Treat the first Preview deployment/request as part of the supervised experiment until this behaviour is observed.


Local Playwright E2E tests retain Preview project composition but select the standard app Worker entrypoint because local Wrangler does not provide Cloudflare's remote Browser binding. CI separately builds the full Preview Worker with synthetic values but does not start it or issue requests to the Browser Run service.
