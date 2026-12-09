# PR Preview environment

A `/preview` request builds the exact prospective merge commit, builds every registered project and its pinned capability dependency graph, assembles the runtime, deploys it with trusted configuration, and runs the configured deployed UI smoke test. Preview is the pre-merge integration environment for project UI, project APIs, capability routes and integrations.

## Existing hosting isolation

- Each PR receives its own Cloudflare Worker Preview deployment (`pr-<number>`) and stable Preview URL. Use the stable per-PR URL so it follows the latest deployment.
- Preview builds the prospective merge commit and every registered project, independently of Production portfolio selection.
- The build consumes PR source, but the credentialed deploy job checks out trusted `main` configuration. PR-controlled code never receives the Cloudflare token.
- Preview uses Development Supabase public build variables. Never map Production Supabase values or Production-only credentials into Preview.

## Resource isolation

- Preview-specific runtime variables and bindings must be declared under the generated Wrangler `previews` block. Worker Previews do not inherit top-level Production settings. The trusted generator is `scripts/create-preview-wrangler-config.mjs`; keep Production configuration independent.
- Worker assets and compatibility settings remain top-level where Cloudflare requires them. Durable Object class migrations remain top-level, while Preview Durable Object bindings belong under `previews.durable_objects.bindings`; Cloudflare provisions isolated Preview namespaces.
- Preview AI is enabled by default for every PR. There is no per-PR opt-in flag. The Preview URL and AI endpoint are public and currently have no rate limiting or authentication. Supervise demos, use invented/non-personal educational content, and monitor account usage.
- CI builds and smoke tests must not invoke inference or mutate external user data. Live AI checks are manual and should use small, controlled requests.

## Current integrations

### Supabase

The client build receives Development Supabase public build variables. These are Development/public client values, not Production credentials. Project-specific RLS and CAPTCHA configuration remains the responsibility of the Development Supabase project.

### Workers AI (`ai` capability)

The trusted Preview generator declares the Workers AI binding and `AI_ENABLED=true` in Preview-scoped configuration. The model is selected by trusted configuration. No rate-limiter binding or namespace is configured. The capability returns unavailable if the Workers AI binding is missing.

Production configuration is independent and remains `AI_ENABLED=false`. The existing per-PR Worker deployment and URL are unchanged.

### Workspace MCP and browser sessions

The workspace Worker optionally exposes authenticated Streamable HTTP MCP at `/mcp`. MCP and browser capability are disabled by default unless explicitly enabled in the trusted Preview configuration. When enabled, configure Preview-scoped Durable Object bindings and authentication deliberately; never assume Preview inherits Production bindings or secrets.

Cloudflare Browser Run is the sole browser execution provider. There is no provider selector, separately hosted browser service, container, or tunnel in the current architecture. GitHub Actions browser tests and deployed Preview UI smoke tests use local Playwright/Chromium or fake contexts on GitHub-hosted runners. They do not acquire Browser Run sessions.

Browser Run is reserved for live ChatGPT-driven browser sessions. A Browser Run HTTP 429 before session acquisition is an upstream capacity blocker and an incomplete live verification, not a passing acceptance run. Reuse one session throughout a coherent manual task and explicitly close it afterward.

MCP authentication supports bearer tokens and Cloudflare Access. Anonymous mode is an explicit setting for supervised, isolated testing only; never use it for persistent or Production access. Use synthetic, disposable data for any public Preview endpoint.

## Adding another capability integration

When a capability needs a platform binding or secret, extend the trusted Preview config generator and its tests in the same change as the capability integration. Document required Actions variable/secret names, resource ownership, least-privilege scope, Preview-only resource identifier, availability behavior, cost/abuse limits and cleanup procedure. Keep binding names expected by capability contracts stable. Do not let PR manifests or PR scripts select arbitrary Cloudflare resources or inject arbitrary Wrangler configuration.

Capabilities that need no external binding are automatically composed and tested with the prospective PR source. Every registered project is built and included in Preview regardless of Production portfolio selection.

## Developer flow

1. Open/update a PR and wait for GitHub to calculate a clean prospective merge commit.
2. Comment `/preview` on the PR when the trusted workflow supports the required Preview deployment.
3. Open the PR-specific Preview URL posted by the workflow. Verify project UI, health/API routes and any explicitly enabled integration using synthetic, disposable data.
4. Verify capability status and the feature flows relevant to that PR. Do not treat a Worker dry-run or local test as deployed Preview verification.
5. For integrations that incur cost or mutate data, perform a small manual test against Preview-only resources; do not run those calls in CI.
6. Request a fresh Preview after further commits. The result is tied to the exact PR head and prospective merge SHA.
7. Close the PR to trigger managed Preview cleanup.
