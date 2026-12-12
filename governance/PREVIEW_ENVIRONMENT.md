# PR Preview environment

A `/preview` request builds the exact prospective merge commit, builds every registered project and its pinned capability dependency graph, assembles the application runtime, deploys it with trusted configuration, and runs deployed UI smoke tests. Preview is the general-purpose pre-merge integration environment for project UI, project APIs, capability routes, assets and integrations. Browser MCP is an optional additional developer capability, not the purpose or prerequisite of Preview.

## Hosting and source isolation

- Each PR receives its own Cloudflare Worker Preview deployment (`pr-<number>`) and stable Preview URL.
- Preview builds the prospective PR merge commit and every registered project, independently of Production portfolio selection.
- The build consumes PR source, but the credentialed deploy job checks out trusted `main` configuration. PR-controlled code never receives the Cloudflare API token.
- Preview uses Development Supabase public build variables. Never map Production Supabase values or Production-only credentials into Preview.
- Production configuration and its Worker entrypoint remain independent.

## Resource isolation

- Preview-specific runtime variables and bindings are declared under the generated Wrangler `previews` block. Worker Previews do not inherit top-level Production settings. The trusted generator is `scripts/create-preview-wrangler-config.mjs`.
- Durable Object class migrations remain top-level, while Preview Durable Object bindings belong under `previews.durable_objects.bindings`; Cloudflare provisions isolated Preview namespaces.
- Preview AI is enabled by default for every PR. The Preview URL and AI endpoint are public and currently have no rate limiting or authentication. Supervise demos, use invented/non-personal content, and monitor account usage.
- CI builds and smoke tests must not invoke inference, initialize MCP, acquire Browser Run sessions or mutate external user data.

## Current integrations

### Supabase

The client build receives `DEVELOPMENT_VITE_SUPABASE_URL`, `DEVELOPMENT_VITE_SUPABASE_PUBLISHABLE_KEY` and `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY`. These are Development/public client values, not Production credentials. Project-specific RLS and CAPTCHA configuration remains the responsibility of the Development Supabase project.

### Workers AI (`ai` capability)

The trusted Preview generator declares the Workers AI binding and `AI_ENABLED=true` in Preview-scoped configuration. The model is selected by trusted configuration. No rate-limiter binding or namespace is configured. The capability returns unavailable if the Workers AI binding is missing.

Production configuration is independent and remains `AI_ENABLED=false`.

### Optional Cloudflare Playwright MCP

The default Preview is the ordinary application Worker built from `src/worker.ts`. It serves all existing project assets and application API routes without a Browser Run binding or browser Durable Object.

To enable the additional browser MCP endpoint for a supervised experiment, set the repository Actions variable `PREVIEW_BROWSER_MCP_ENABLED=true` before requesting `/preview`. The default is `false`.

When enabled:

- The Preview build selects `src/preview-worker.ts`, which adds the official Cloudflare `@cloudflare/playwright-mcp` endpoint at Streamable HTTP `/mcp`.
- The wrapper delegates every non-MCP request to the standard application Worker, preserving its `/api/*` handlers and static asset serving.
- The trusted Preview configuration adds the Cloudflare `BROWSER` binding, the `WorkspaceMCP` Durable Object binding and the required `no_websocket_standard_binary_type` compatibility flag.
- Cloudflare owns Browser Run acquisition, provider session identifiers, quotas and inactivity expiry. The official Playwright MCP package owns browser tools. Kit adds no browser-operation implementation, session API, session directory, accounting, keep-alive, retry or recovery logic.
- The endpoint is anonymous and must be used only with synthetic, disposable, non-sensitive content. Do not connect personal accounts or enter credentials.
- Automated acceptance checks only `GET /mcp/health`; they do not initialize an MCP session or invoke browser tools.

A successful health check proves that the Preview route and required binding are present. It does not prove MCP initialization, tool discovery, browser acquisition, session reuse or recovery. Those require a separately authorized, supervised ChatGPT connection experiment. The official factory creates a connection promise at module scope; source inspection does not establish whether that alone starts Browser Run acquisition. Do not assume that deployment or ordinary requests are quota-neutral while the optional integration is enabled.

The Preview deployment workflow uses trusted configuration from `main`. Changes to the trusted Preview generator/workflow in a PR do not take effect for that PR's `/preview` run until those changes have reached `main`. Do not work around this by executing PR-controlled deployment scripts with Cloudflare credentials.

## Adding another capability integration

When a capability needs a platform binding or secret, extend the trusted Preview config generator and its tests in the same change as the capability integration. Document required Actions variable/secret names, resource ownership, least-privilege scope, Preview-only resource identifier, availability behaviour, cost/abuse limits and cleanup procedure. Keep the binding name expected by the capability contract stable. Do not let PR manifests or PR scripts select arbitrary Cloudflare resources or inject arbitrary Wrangler configuration.

Capabilities that need no external binding are automatically composed and tested with the prospective PR source. Every registered project is built and included in Preview regardless of Production portfolio selection.

## Developer flow

1. Open/update a PR and wait for GitHub to calculate a clean prospective merge commit.
2. Comment `/preview` on the PR. The ordinary application Preview runs whether or not browser MCP is enabled.
3. Open the PR-specific Preview URL posted by the workflow. Verify the project UI, health/API routes, capabilities and assets using synthetic, disposable data.
4. For a separately authorized browser experiment only, set `PREVIEW_BROWSER_MCP_ENABLED=true` before requesting a fresh `/preview`. The readiness check does not consume a Browser Run session by intentionally initializing MCP or invoking a browser tool; module-scope acquisition behaviour remains unverified.
5. Verify capability status and feature flows relevant to the PR. AI status should report available when Cloudflare accepts the trusted Preview Workers AI binding.
6. The result is tied to the exact PR head and prospective merge SHA. Close the PR to trigger managed Preview cleanup.

Local Playwright E2E retains Preview project composition but selects the standard application Worker because local Wrangler does not provide Cloudflare's remote Browser binding. CI separately builds the optional Preview browser Worker with synthetic values; it does not start the Worker or issue requests to Browser Run.
