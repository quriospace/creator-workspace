# PR Preview environment

PR Preview is the pre-merge integration environment for the whole workspace. A `/preview` request builds the exact prospective merge commit, builds every registered project and its pinned capability dependency graph, assembles the runtime, deploys it with trusted configuration, and runs deployed smoke tests. It is intended to let developers and ChatGPT sessions verify project UI, project APIs, capability routes and integrations before merge.

## Isolation contract

- Preview is a separate Cloudflare Worker deployment per PR (`pr-<number>`); it never deploys the Production Worker.
- The build consumes PR source, but the credentialed deploy job checks out trusted `main` configuration. PR-controlled code never receives the Cloudflare token.
- Preview uses Development Supabase public build variables. Never map Production Supabase values or Production-only credentials into Preview.
- Preview Worker bindings are declared only by the trusted Preview configuration generator, `scripts/create-preview-wrangler-config.mjs`. Never copy the Production `wrangler.jsonc` bindings or namespace IDs into Preview.
- Optional integrations are explicitly enabled. A missing binding must produce a clear unavailable status, not a fake success or silent fallback.
- Each integration must use Preview/Development resources, scoped credentials, bounded access and a cleanup/rotation plan. Never attach a Production database, bucket, queue, rate-limit namespace, Durable Object namespace or secret to a PR Worker.
- CI builds and smoke tests must not invoke paid inference or mutate external user data. Live integration checks are manual or use dedicated disposable test data.

## Current integrations

### Supabase

The client build receives `DEVELOPMENT_VITE_SUPABASE_URL`, `DEVELOPMENT_VITE_SUPABASE_PUBLISHABLE_KEY` and `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY`. These are Development/public client values, not Production credentials. Project-specific RLS and CAPTCHA configuration remains the responsibility of the Development Supabase project.

### Workers AI (`ai` capability)

Inference is disabled by default in PR Preview. The AI status route is still composed and reports unavailable. To opt in for a controlled manual demo, configure these repository Actions variables:

- `PREVIEW_AI_ENABLED=true`
- `PREVIEW_AI_RATE_LIMIT_NAMESPACE_ID=<dedicated Preview-only Cloudflare rate-limit namespace ID>`

The namespace must be provisioned in the same Cloudflare account as the Preview Worker and must not be the Production namespace. The trusted generator attaches the Workers AI binding and the five-requests-per-minute Preview rate limiter only when both settings are valid. Setting the enable flag without a namespace fails deployment configuration; it does not silently deploy an unprotected AI endpoint.

The limiter is approximate and per client IP/location; it is not authentication or a hard global spend cap. The Preview URL is publicly reachable. Enable inference only for a short, supervised verification window, use invented/non-personal educational content, monitor account usage, and turn `PREVIEW_AI_ENABLED` back off after the demo. Do not add inference calls to CI.

## Adding another capability integration

When a capability needs a platform binding or secret, extend the trusted Preview config generator and its tests in the same change as the capability integration. Document the exact Actions variable/secret names, resource ownership, least-privilege scope, Preview-only resource identifier, availability behavior, cost/abuse limits and cleanup procedure. Keep the binding name expected by the capability contract stable. Do not let PR manifests or PR scripts select arbitrary Cloudflare resources or inject arbitrary Wrangler configuration.

Capabilities that need no external binding are automatically composed and tested with the prospective PR source. Every registered project is built and included in Preview regardless of Production portfolio selection.

## Developer flow

1. Open/update a PR and wait for GitHub to calculate a clean prospective merge commit.
2. Comment `/preview` on the PR.
3. Open the Preview URL posted by the workflow. Verify the project's UI and its health/API routes.
4. Verify capability status and the feature flows relevant to that PR. If an optional integration is not enabled, confirm the documented unavailable state.
5. For integrations that incur cost or mutate data, perform a small manual test against Preview-only resources; do not run those calls in CI.
6. After further commits, request a fresh `/preview`. The result is tied to the exact PR head and prospective merge SHA.
7. Close the PR to trigger managed Preview cleanup.
