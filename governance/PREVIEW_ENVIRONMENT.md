# PR Preview environment

A `/preview` request builds the exact prospective merge commit, builds every registered project and its pinned capability dependency graph, assembles the runtime, deploys it with trusted configuration, and runs deployed smoke tests. Preview is the pre-merge integration environment for project UI, project APIs, capability routes and integrations.

## Existing hosting isolation

- Each PR already receives its own Cloudflare Worker Preview deployment (`pr-<number>`) and stable Preview URL. Each deployment also has an immutable deployment URL; smoke tests and reviewers should use the stable per-PR Preview URL so it follows the latest deployment.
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

The client build receives `DEVELOPMENT_VITE_SUPABASE_URL`, `DEVELOPMENT_VITE_SUPABASE_PUBLISHABLE_KEY` and `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY`. These are Development/public client values, not Production credentials. Project-specific RLS and CAPTCHA configuration remains the responsibility of the Development Supabase project.

### Workers AI (`ai` capability)

The trusted Preview generator declares the Workers AI binding and `AI_ENABLED=true` in Preview-scoped configuration. The model is selected by trusted configuration. No rate-limiter binding or namespace is configured. The capability returns unavailable if the Workers AI binding is missing.

Production configuration is independent and remains `AI_ENABLED=false`. The existing per-PR Worker deployment and URL are unchanged.

### Workspace MCP and browser sessions

The trusted Preview generator declares `MCP_ENABLED=true`, `BROWSER_ENABLED=true`, `MCP_BROWSER_TOOLS_ENABLED=true` and `MCP_AUTH_MODE=none`, alongside Preview-scoped browser-session Durable Objects. The MCP asset matcher is `/mcp*`, so both the exact endpoint and subpaths reach the Worker handler. MCP and the shared `/api/v1/sessions` REST API are anonymous in Preview; use only disposable, non-sensitive test content.

The browser execution provider is selected by the repository Actions variable `PREVIEW_BROWSER_PROVIDER`:

- `cloudflare` (default when the variable is unset) attaches the Preview Browser binding and selects `BROWSER_PROVIDER=cloudflare`.
- `self-hosted` builds the Playwright provider from the exact prospective merge source, starts it with bounded container resources, exposes it through a pinned, temporary Cloudflare Quick Tunnel, and selects `BROWSER_PROVIDER=self-hosted`. The generated Preview config omits the Cloudflare Browser binding and supplies the temporary service URL.
- The workflow deploys exactly one Worker Preview (`pr-<number>`) per `/preview` run. The expanded MCP/browser/REST acceptance suite runs in the same job while the selected provider is available. Change `PREVIEW_BROWSER_PROVIDER` and comment `/preview` again to test the other provider; no second Worker is created.
- The self-hosted HTTP API is anonymous only for this ephemeral Preview service and tunnel. The public Preview Worker surfaces are also anonymous. These are temporary test settings, not Production authentication policy. Production self-hosted deployments default to bearer authentication and must use private TLS ingress; do not carry Preview's `none` mode into Production.

The acceptance suite verifies tool discovery, stable tab ordering/list/open/select/close, concurrent session isolation, reset isolation, bidirectional REST/MCP state sharing, back navigation, screenshot PNG validity and cleanup. A Browser Run HTTP 429 before session acquisition is an incomplete provider-capacity result, not a passing acceptance run. Self-hosted acceptance does not validate Cloudflare Browser Run quotas or its remote execution.

Anonymous access makes the Preview and the ephemeral self-hosted provider URL publicly reachable. Use synthetic, disposable data only. Production configuration and authentication remain independent and unchanged.

## Adding another capability integration

When a capability needs a platform binding or secret, extend the trusted Preview config generator and its tests in the same change as the capability integration. Document any required Actions variable/secret names, resource ownership, least-privilege scope, Preview-only resource identifier, availability behavior, cost/abuse limits and cleanup procedure. Keep the binding name expected by the capability contract stable. Do not let PR manifests or PR scripts select arbitrary Cloudflare resources or inject arbitrary Wrangler configuration.

Capabilities that need no external binding are automatically composed and tested with the prospective PR source. Every registered project is built and included in Preview regardless of Production portfolio selection.

## Developer flow

1. Open/update a PR and wait for GitHub to calculate a clean prospective merge commit.
2. Set the repository variable `PREVIEW_BROWSER_PROVIDER` to `cloudflare` or `self-hosted` (unset defaults to `cloudflare`).
3. Comment `/preview` on the PR.
4. Open the existing PR-specific Preview URL posted by the workflow. Verify the project UI, health/API routes and anonymous MCP/browser endpoints using only synthetic, disposable data.
5. Verify capability status and the feature flows relevant to that PR. AI status should report available when Cloudflare accepts the trusted Preview Workers AI binding.
6. For integrations that incur cost or mutate data, perform a small manual test against Preview-only resources; do not run those calls in CI.
7. Change the provider variable and request a fresh `/preview` to test the other provider, or request a fresh run after further commits. The result is tied to the exact PR head and prospective merge SHA.
8. Close the PR to trigger managed Preview cleanup.
