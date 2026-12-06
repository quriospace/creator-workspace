# PR Preview environment

A `/preview` request builds the exact prospective merge commit, builds every registered project and its pinned capability dependency graph, assembles the runtime, deploys it with trusted configuration, and runs deployed smoke tests. Preview is the pre-merge integration environment for project UI, project APIs, capability routes and integrations.

## Existing hosting isolation

- Each PR already receives its own Cloudflare Worker Preview deployment (`pr-<number>`) and Preview URL. This per-PR hosting isolation is existing behavior; this change does not create it or change the build, deployment or URL model.
- Preview builds the prospective merge commit and every registered project, independently of Production portfolio selection.
- The build consumes PR source, but the credentialed deploy job checks out trusted `main` configuration. PR-controlled code never receives the Cloudflare token.
- Preview uses Development Supabase public build variables. Never map Production Supabase values or Production-only credentials into Preview.

## Resource isolation

- Preview Worker bindings are declared only by the trusted Preview configuration generator, `scripts/create-preview-wrangler-config.mjs`. Never copy Production bindings or namespace IDs into Preview.
- Preview AI is enabled by default for every PR. There is no per-PR opt-in flag. The Preview URL and AI endpoint are public and currently have no rate limiting or authentication. Supervise demos, use invented/non-personal educational content, and monitor account usage.
- CI builds and smoke tests must not invoke inference or mutate external user data. Live AI checks are manual and should use small, controlled requests.

## Current integrations

### Supabase

The client build receives `DEVELOPMENT_VITE_SUPABASE_URL`, `DEVELOPMENT_VITE_SUPABASE_PUBLISHABLE_KEY` and `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY`. These are Development/public client values, not Production credentials. Project-specific RLS and CAPTCHA configuration remains the responsibility of the Development Supabase project.

### Workers AI (`ai` capability)

The trusted Preview generator always attaches the Workers AI binding and sets `AI_ENABLED=true`. The model is selected by trusted configuration. No rate-limiter binding or namespace is configured. The capability returns unavailable if the Workers AI binding is missing.

Production configuration is independent and remains `AI_ENABLED=false`. The existing per-PR Worker deployment and URL are unchanged.

### Workspace MCP and browser sessions

The trusted Preview generator enables the workspace MCP gateway at `/mcp`, Browser Run binding, and the browser-session Durable Objects. MCP and the shared `/api/v1/sessions` REST API use the same authorization gate. Preview currently sets `MCP_AUTH_MODE=none` so ChatGPT custom MCP clients that cannot attach arbitrary authorization headers can connect during supervised integration testing. This makes both endpoints publicly accessible on the PR Preview URL; use only disposable, non-sensitive test content and do not expose the Preview broadly.

Anonymous access is a temporary Preview-only compatibility measure, not the production authentication design. Production continues to use its own configuration and defaults. Follow-up: design and implement one authentication mechanism shared by REST and MCP that works with ChatGPT custom MCP clients without arbitrary extra request headers. Do not treat anonymous access or bearer-header-only auth as the long-term solution.

After deployment, the trusted Preview workflow runs `platform/mcp/scripts/smoke-test.mjs` against the exact prospective merge artifact without exposing the Cloudflare deployment token to PR source. The expanded acceptance verifies tool discovery, stable tab ordering/list/open/select/close, concurrent session isolation, reset isolation, bidirectional REST/MCP state sharing, back navigation, screenshot PNG validity and cleanup. It does not authenticate a user or exercise Production. A Browser Run HTTP 429 before session acquisition is an incomplete provider-capacity result, not a passing acceptance run.

## Adding another capability integration

When a capability needs a platform binding or secret, extend the trusted Preview config generator and its tests in the same change as the capability integration. Document any required Actions variable/secret names, resource ownership, least-privilege scope, Preview-only resource identifier, availability behavior, cost/abuse limits and cleanup procedure. Keep the binding name expected by the capability contract stable. Do not let PR manifests or PR scripts select arbitrary Cloudflare resources or inject arbitrary Wrangler configuration.

Capabilities that need no external binding are automatically composed and tested with the prospective PR source. Every registered project is built and included in Preview regardless of Production portfolio selection.

## Developer flow

1. Open/update a PR and wait for GitHub to calculate a clean prospective merge commit.
2. Comment `/preview` on the PR.
3. Open the existing PR-specific Preview URL posted by the workflow. Verify the project UI, health/API routes and anonymous MCP/browser endpoints using only synthetic, disposable data.
4. Verify capability status and the feature flows relevant to that PR. AI status should report available when Cloudflare accepts the trusted Preview Workers AI binding.
5. For integrations that incur cost or mutate data, perform a small manual test against Preview-only resources; do not run those calls in CI.
6. After further commits, request a fresh `/preview`. The result is tied to the exact PR head and prospective merge SHA.
7. Close the PR to trigger managed Preview cleanup.
