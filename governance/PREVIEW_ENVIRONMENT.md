# PR Preview environment

A `/preview` request deploys the workspace integration Preview. Pushes, PR synchronization and validation completion never deploy automatically. It builds the prospective merge commit and deploys the workspace Worker with trusted default-branch configuration and Preview-only bindings. A newer `/preview` request for the same PR cancels an older in-progress request. Closing a PR automatically cleans up the workspace Preview. Project Previews are separate: comment `/preview <project-id>` to build and deploy exactly one selected project through the platform package. See [Project deployment](PROJECT_DEPLOYMENT.md). Production is independently configured and is not deployed by this workflow.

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

1. Open or update a PR and wait for a clean prospective merge commit.
2. Comment `/preview`; wait for workspace build, deployment and smoke checks.
3. Optionally comment `/preview <project-id>` to deploy one isolated project Preview; only that project's pinned capability closure is built.
4. Verify the returned URLs using synthetic data. Treat MCP discovery separately from browser-operation verification.
5. Close the PR to trigger managed Preview cleanup.

Local Playwright uses the standard application Worker; deployed Preview uses the MCP-enabled Worker.


## Production deployment

Production is never deployed automatically by a push, PR merge, validation completion or Preview request.

1. Merge the reviewed change to `main` and wait for the complete **Validate workspace** workflow to succeed for that exact main commit.
2. Open **Actions → Deploy Cloudflare production → Run workflow** and select `main`.
3. Set the required `confirm_production` input to true. The workflow independently verifies that the selected SHA is still the current `main` head and has a successful main-branch validation run.
4. The Production environment's configured approval rules remain in force. The deploy job rechecks freshness immediately before deployment, serializes production deployments, and runs the configured production smoke test afterward.

After all required validation jobs succeed on a main-branch push, the Validate workspace workflow creates eligible immutable project/capability release tags in a separate, permission-scoped job when an append-only release request was included. Creating a source-control tag is not a Preview or Production deployment.


## Turnstile and MCP OAuth (Development)

Preview deployments require `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY`, `DEVELOPMENT_TURNSTILE_SECRET_KEY`, `DEVELOPMENT_TURNSTILE_SESSION_SECRET`, `DEVELOPMENT_MCP_OAUTH_PASSPHRASE`, and `DEVELOPMENT_OAUTH_KV_NAMESPACE_ID`. The three secrets are installed as Worker secrets; the KV namespace ID is injected as the `OAUTH_KV` binding. Keep private keys out of Vite variables. `/mcp` and `/sse` require OAuth 2.1 authorization with PKCE; the authorization page also requires Turnstile and the shared passphrase. Its same-origin POST is submitted with `fetch`; the Worker returns the validated OAuth callback URL as same-origin JSON, and the page then navigates to that URL. This avoids browser differences where `form-action 'self'` blocks a cross-origin redirect after an otherwise successful same-origin form POST, without broadening the CSP. Only deploy reviewed, trusted PR source to Preview because PR code receives these runtime secrets.


## MCP diagnostics

Preview MCP exceptions are logged with the Cloudflare Ray ID, request method/path, duration, exception class, and redacted message/stack. Never log request bodies, authorization headers, OAuth tokens, passphrases, or raw session IDs. Use the Ray ID to correlate a client-side failure with the Worker exception trace.


## Project-access Turnstile configuration

Preview uses the Development Turnstile site key, Siteverify secret and session-signing secret as Worker runtime configuration. They are separate from the MCP OAuth passphrase and OAuth KV binding. The shared project gate fails closed with an actionable 503 if any required value is absent or the signing secret is shorter than 32 characters. The OAuth authorization challenge remains a separate policy with its own action validation; sharing a Siteverify secret does not share sessions or authorization decisions.

Production requires GitHub Production environment variable `PRODUCTION_VITE_TURNSTILE_SITE_KEY` and secrets `PRODUCTION_TURNSTILE_SECRET_KEY` and `PRODUCTION_TURNSTILE_SESSION_SECRET`. The manual Production workflow validates these values before deploying and installs the Worker runtime secrets. The Production site key is also passed to the public client build as `VITE_TURNSTILE_SITE_KEY`; private Siteverify/signing secrets are never build variables.
