# PR Preview environment

A `/preview` request builds the exact prospective merge commit, builds every registered project and its pinned capability dependency graph, assembles the runtime, deploys it with trusted configuration, and runs deployed smoke tests. Preview is the pre-merge integration environment for project UI, project APIs, capability routes and integrations.

## Existing hosting isolation

- Each PR already receives its own Cloudflare Worker Preview deployment (`pr-<number>`) and Preview URL. This per-PR hosting isolation is existing behavior; this change does not create it or change the build, deployment or URL model.
- Preview builds the prospective merge commit and every registered project, independently of Production portfolio selection.
- The build consumes PR source, but the credentialed deploy job checks out trusted `main` configuration. PR-controlled code never receives the Cloudflare token.
- Preview uses Development Supabase public build variables. Never map Production Supabase values or Production-only credentials into Preview.

## Resource isolation

- Worker deployments and backing resources are separate isolation dimensions. A distinct PR Worker and URL do not create a distinct rate-limit namespace or isolate its counters.
- Preview Worker bindings are declared only by the trusted Preview configuration generator, `scripts/create-preview-wrangler-config.mjs`. Never copy Production bindings or namespace IDs into Preview.
- Production and Preview use distinct rate-limit namespace IDs. All PR Preview Workers share one fixed Preview-only namespace ID; do not create a namespace per PR or reuse the Production ID. Cloudflare namespace IDs are user-defined numeric identifiers in Worker configuration, not separately provisioned resources.
- The shared Preview namespace applies the AI limit of five requests per 60 seconds per client IP key across Preview deployments. Requests from the same IP key against different PR Preview URLs share quota. Cloudflare rate limiting is approximate, not authentication and not a strict global spend cap.
- The trusted generator uses the fixed Preview-only namespace ID `1469613336`; no repository Actions variable or separate namespace-provisioning step is required. Keep this ID distinct from the Production ID (`1469613335` in the AI capability PR). If Cloudflare reports an ID conflict or another configuration issue, revisit the identifier before enabling Preview inference.
- Preview AI is enabled by default for every PR. There is no per-PR opt-in flag. The Preview URL and AI endpoint are public; supervise demos, use invented/non-personal educational content, and monitor account usage.
- CI builds and smoke tests must not invoke inference or mutate external user data. Live AI checks are manual and should use small, controlled requests.

## Current integrations

### Supabase

The client build receives `DEVELOPMENT_VITE_SUPABASE_URL`, `DEVELOPMENT_VITE_SUPABASE_PUBLISHABLE_KEY` and `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY`. These are Development/public client values, not Production credentials. Project-specific RLS and CAPTCHA configuration remains the responsibility of the Development Supabase project.

### Workers AI (`ai` capability)

The trusted Preview generator always attaches the Workers AI binding, sets `AI_ENABLED=true`, and attaches `AI_RATE_LIMITER` using the fixed shared Preview namespace ID `1469613336`. The model is selected by trusted configuration. The capability returns unavailable if its binding is missing or the limiter fails; the limiter fails closed. The namespace ID is a trusted configuration constant, not a repository Actions variable.

Production configuration is independent and remains `AI_ENABLED=false`. The existing per-PR Worker deployment and URL are unchanged.

## Adding another capability integration

When a capability needs a platform binding or secret, extend the trusted Preview config generator and its tests in the same change as the capability integration. Document any required Actions variable/secret names, resource ownership, least-privilege scope, Preview-only resource identifier, availability behavior, cost/abuse limits and cleanup procedure. Keep the binding name expected by the capability contract stable. Do not let PR manifests or PR scripts select arbitrary Cloudflare resources or inject arbitrary Wrangler configuration.

Capabilities that need no external binding are automatically composed and tested with the prospective PR source. Every registered project is built and included in Preview regardless of Production portfolio selection.

## Developer flow

1. Open/update a PR and wait for GitHub to calculate a clean prospective merge commit.
2. Comment `/preview` on the PR.
3. Open the existing PR-specific Preview URL posted by the workflow. Verify the project UI and its health/API routes.
4. Verify capability status and the feature flows relevant to that PR. AI status should report available when Cloudflare accepts the trusted Preview bindings.
5. For integrations that incur cost or mutate data, perform a small manual test against Preview-only resources; do not run those calls in CI.
6. After further commits, request a fresh `/preview`. The result is tied to the exact PR head and prospective merge SHA.
7. Close the PR to trigger managed Preview cleanup.
