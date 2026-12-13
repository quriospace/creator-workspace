# PR Preview environment

A `/preview` request is the only way to deploy a PR Preview. Pushes, PR synchronization and validation completion never deploy automatically. The request builds the prospective merge commit, includes every registered project and pinned capability, deploys an isolated Worker with trusted default-branch configuration, and runs deployed UI smoke tests. A newer `/preview` request for the same PR cancels an older in-progress request. Closing a PR automatically cleans up its managed Preview; cleanup is not a deployment. Production is independently configured and is not deployed by this workflow.

## Configuration and isolation

- Each PR receives an isolated Worker Preview named `pr-<number>`.
- PR source is built without Cloudflare credentials; the deploy job checks out trusted configuration.
- Use Development Supabase public build values and separately provisioned Preview resources only. Never reuse Production credentials or resources.
- `wrangler.preview.jsonc` owns Preview bindings and variables; `wrangler.jsonc` remains the Production configuration.
- Preview AI and MCP endpoints are currently unauthenticated and have no rate limiting. Use synthetic, disposable, non-sensitive content only.

## Integrations

The Preview uses Development Supabase values (`DEVELOPMENT_VITE_SUPABASE_URL`, `DEVELOPMENT_VITE_SUPABASE_PUBLISHABLE_KEY`, and `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY`) and the trusted `AI` binding with `AI_ENABLED=true`. Production keeps AI disabled.

Every deployed Preview exposes Cloudflare's official Playwright MCP over Streamable HTTP at `/mcp` and legacy SSE at `/sse` (with `/sse/message`). It uses the Preview-only `BROWSER` binding and `WorkspaceMCP` Durable Object; other requests continue through the standard application Worker.

The deployed UI smoke test verifies the generated project APIs and confirms that the Preview AI status endpoint reports availability. After this PR is merged, the default-branch Preview workflow will make four bounded live tutor inference requests covering fractions, Newton's third law, a contextual Newton follow-up and photosynthesis practice questions. It rejects internal planning text, unfinished numbered output, pipe delimiters, repeated substantial sentences/lines and unsolicited code. This costs up to four Preview inference calls per `/preview` request and uses no personal data. The current pre-merge Preview workflow does not yet run this new step. Local Playwright uses the standard application Worker and Production-style `AI_ENABLED=false`; the shared smoke test expects AI availability only when `E2E_BASE_URL` targets the deployed Preview. CI also verifies MCP initialization and tool schemas, not browser operations or the complete Browser Run lifecycle. Cloudflare owns Browser Run sessions, quotas and inactivity expiry. See [Browser execution direction](BROWSER_EXECUTION_DIRECTION.md) for the authoritative architecture, experiment history, diagnostic findings and pending lifecycle verification. [Playwright guidance](PLAYWRIGHT.md) covers local and hosted test execution.

## Developer flow

1. Open or update a PR and wait for a clean prospective merge commit.
2. Comment `/preview`; wait for build, deployment and smoke checks.
3. Verify the PR-specific URL using synthetic data. Treat MCP discovery separately from browser-operation verification.
4. Close the PR to trigger managed Preview cleanup.

Local Playwright uses the standard application Worker; deployed Preview uses the MCP-enabled Worker.


## Production deployment

Production is never deployed automatically by a push, PR merge, validation completion or Preview request.

1. Merge the reviewed change to `main` and wait for the complete **Validate workspace** workflow to succeed for that exact main commit.
2. Open **Actions → Deploy Cloudflare production → Run workflow** and select `main`.
3. Set the required `confirm_production` input to true. The workflow independently verifies that the selected SHA is still the current `main` head and has a successful main-branch validation run.
4. The Production environment's configured approval rules remain in force. The deploy job rechecks freshness immediately before deployment, serializes production deployments, and runs the configured production smoke test afterward.

After all required validation jobs succeed on a main-branch push, the Validate workspace workflow creates eligible immutable project/capability release tags in a separate, permission-scoped job when an append-only release request was included. Creating a source-control tag is not a Preview or Production deployment.
