# PR Preview environment

A `/preview` comment from an owner, member or collaborator is the only way to deploy a PR Preview. Before building, the Preview workflow requires the latest completed **Validate workspace** check to have succeeded for the exact current PR HEAD.

Validation is manual and runs from trusted `main`: open **Actions → Validate workspace → Run workflow**, leave the ref as `main`, and enter the PR number. The workflow validates the exact PR HEAD and creates the required `required` check on that commit. Fork PRs are not currently eligible for this validation path; use a branch in this repository. For a main-branch validation, leave the PR number blank.

The Preview workflow builds the prospective merge commit, includes every registered project and pinned capability, deploys an isolated Worker with trusted default-branch configuration, and runs deployed UI smoke tests. A newer `/preview` request for the same PR cancels an older in-progress request. Closing a PR automatically triggers the separate PR lifecycle workflow to clean up its managed Preview; cleanup does not depend on validation. Production is independently configured and is not deployed by this workflow.

## Runner selection

All workflow jobs use the repository variable `PREFERRED_RUNNER`:
- Unset or `github`: GitHub-hosted `ubuntu-latest` (default).
- `self-hosted`: a runner with the `self-hosted` label.

The selected runner is used directly; an offline runner does not automatically fail over to the other runner type. Self-hosted runners must be isolated appropriately for executing PR-controlled validation and build code.

## Configuration and isolation

- Each PR receives an isolated Worker Preview named `pr-<number>`.
- PR source is built without Cloudflare credentials; the deploy job checks out trusted configuration.
- Use Development Supabase public build values and separately provisioned Preview resources only. Never reuse Production credentials or resources.
- `wrangler.preview.jsonc` owns Preview bindings and variables; `wrangler.jsonc` remains the Production configuration.
- Preview MCP endpoints are protected by OAuth 2.1 with PKCE; authorization additionally requires Turnstile and the shared Preview passphrase. The Preview AI endpoint remains unauthenticated and has no rate limiting. Use synthetic, disposable, non-sensitive content only.

## Integrations

The Preview uses Development Supabase values (`DEVELOPMENT_VITE_SUPABASE_URL`, `DEVELOPMENT_VITE_SUPABASE_PUBLISHABLE_KEY`, and `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY`) and the trusted `AI` binding with `AI_ENABLED=true`. Production keeps AI disabled.

Every deployed Preview exposes Cloudflare's official Playwright MCP over Streamable HTTP at `/mcp` and legacy SSE at `/sse` (with `/sse/message`). It uses the Preview-only `BROWSER` binding and `WorkspaceMCP` Durable Object; other requests continue through the standard application Worker.

The Preview smoke test verifies unauthenticated OAuth challenges for Streamable HTTP and SSE, protected-resource and authorization-server metadata, PKCE/CIMD discovery, and the public health response; it does not complete interactive authorization or invoke authenticated tools. Manual verification has confirmed successful ChatGPT OAuth and Streamable HTTP tool discovery/invocation, plus SSE tool listing in Cloudflare AI Playground. SSE invocation and the complete Browser Run session lifecycle are not claimed as verified. Cloudflare owns Browser Run sessions, quotas and inactivity expiry. See [Browser execution direction](BROWSER_EXECUTION_DIRECTION.md) for the current architecture and verification record. [Playwright guidance](PLAYWRIGHT.md) covers local and hosted test execution.

## Developer flow

1. Open or update a PR.
2. Run **Actions → Validate workspace → Run workflow** from `main`, enter the PR number, and wait for the `required` check to succeed on the exact PR HEAD.
3. Comment `/preview`; wait for build, deployment and smoke checks.
4. Verify the PR-specific URL using synthetic data. Treat MCP discovery separately from browser-operation verification.
5. Close the PR. The PR lifecycle workflow automatically removes its managed Preview. If the PR was merged to `main`, it independently verifies the latest successful validation check for the exact PR HEAD and creates eligible immutable release tags on the merge commit.

Local Playwright uses the standard application Worker; deployed Preview uses the MCP-enabled Worker.

## Production deployment

Production is never deployed automatically by a push, PR merge, validation completion or Preview request.

1. Configure GitHub branch protection for `main` to require the `required` check from GitHub Actions and require the branch to be up to date. The repository API connection used for this change cannot administer branch protection, so this setting must be enabled in GitHub repository settings.
2. Merge the reviewed PR only after the exact PR HEAD's `required` check succeeds.
3. After merge, run **Actions → Validate workspace → Run workflow** from `main` with the PR number blank. Wait for validation of the exact current main commit.
4. Run **Actions → Deploy Cloudflare production → Run workflow** from `main`, and set `confirm_production` to true. The workflow independently verifies the latest successful explicit validation run for that exact SHA and rechecks main freshness before Production secret changes and deployment.
5. The Production environment's configured approval rules remain in force. Production deployments are serialized and run the configured smoke test afterward.

Release tagging is separate from deployment. The PR lifecycle workflow creates immutable project/capability tags automatically after a merged PR to `main`, but only after confirming that the latest explicit validation check succeeded for the exact PR HEAD. It executes trusted release automation from the default branch against the merged commit's tree.

## Turnstile and MCP OAuth (Development)

Preview deployments require `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY`, `DEVELOPMENT_TURNSTILE_SECRET_KEY`, `DEVELOPMENT_TURNSTILE_SESSION_SECRET`, `DEVELOPMENT_MCP_OAUTH_PASSPHRASE`, and `DEVELOPMENT_OAUTH_KV_NAMESPACE_ID`. The three secrets are installed as Worker secrets; the KV namespace ID is injected as the `OAUTH_KV` binding. Keep private keys out of Vite variables. `/mcp` and `/sse` require OAuth 2.1 authorization with PKCE; the authorization page also requires Turnstile and the shared passphrase. Its same-origin POST is submitted with `fetch`; the Worker returns the validated OAuth callback URL as same-origin JSON, and the page then navigates to that URL. This avoids browser differences where `form-action 'self'` blocks a cross-origin redirect after an otherwise successful same-origin form POST, without broadening the CSP. Only deploy reviewed, trusted PR source to Preview because PR code receives these runtime secrets.

## MCP diagnostics

Preview MCP exceptions are logged with the Cloudflare Ray ID, request method/path, duration, exception class, and redacted message/stack. Never log request bodies, authorization headers, OAuth tokens, passphrases, or raw session IDs. Use the Ray ID to correlate a client-side failure with the Worker exception trace.

## Project-access Turnstile configuration

Preview uses the Development Turnstile site key, Siteverify secret and session-signing secret as Worker runtime configuration. They are separate from the MCP OAuth passphrase and OAuth KV binding. The shared project gate fails closed with an actionable 503 if any required value is absent or the signing secret is shorter than 32 characters. The OAuth authorization challenge remains a separate policy with its own action validation; sharing a Siteverify secret does not share sessions or authorization decisions.

Production requires GitHub Production environment variable `PRODUCTION_VITE_TURNSTILE_SITE_KEY` and secrets `PRODUCTION_TURNSTILE_SECRET_KEY` and `PRODUCTION_TURNSTILE_SESSION_SECRET`. The manual Production workflow validates these values before deploying and installs the Worker runtime secrets. The Production site key is also passed to the public client build as `VITE_TURNSTILE_SITE_KEY`; private Siteverify/signing secrets are never build variables.
