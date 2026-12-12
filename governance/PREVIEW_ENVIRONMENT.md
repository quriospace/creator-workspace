# PR Preview environment

A `/preview` request builds the exact prospective merge commit, includes every registered project and pinned capability, deploys an isolated Worker using trusted configuration, and runs deployed UI smoke tests. Preview is the general-purpose pre-merge integration environment; Production remains independently configured.

## Isolation and hosting

- Each PR receives an isolated Worker Preview named `pr-<number>` and a stable URL.
- The build consumes PR source, while the credentialed deploy job checks out trusted default-branch configuration. PR-controlled code does not receive the Cloudflare API token.
- Preview uses Development Supabase public build variables and separately provisioned Preview resources. Never use Production credentials or resources.
- `wrangler.preview.jsonc` is the declarative source of truth for Preview bindings, variables, migrations, compatibility flags and Worker-first routes. `wrangler.jsonc` remains the Production configuration.
- Preview AI is enabled by trusted configuration. The public Preview and AI endpoints currently have no rate limiting or authentication; use invented, non-personal content and monitor account usage.

## Integrations

### Supabase

The client build receives `DEVELOPMENT_VITE_SUPABASE_URL`, `DEVELOPMENT_VITE_SUPABASE_PUBLISHABLE_KEY` and `DEVELOPMENT_VITE_TURNSTILE_SITE_KEY`. These are Development/public client values. Project-specific RLS and CAPTCHA configuration belongs to the Development Supabase project.

### Workers AI

The trusted Preview config declares the `AI` binding and `AI_ENABLED=true`. No rate-limiter binding or namespace is configured. The capability reports unavailable if the binding is missing. Production remains `AI_ENABLED=false`.

### Cloudflare Playwright MCP / Browser Run

Every deployed Preview exposes Cloudflare's official [Playwright MCP package](https://github.com/cloudflare/browser-run/tree/main/packages/playwright-mcp-cloudflare) through `/mcp` (Streamable HTTP) and `/sse` (legacy SSE, with `/sse/message`). The Preview Worker delegates all non-MCP requests to the standard application Worker.

The trusted Preview config declares the `BROWSER` binding, `WorkspaceMCP` Durable Object, `MCP_ENABLED=true` and required compatibility flag. The endpoint is anonymous: use synthetic, disposable, non-sensitive content only; do not sign in to personal accounts or enter credentials.

CI checks MCP initialization and tool schemas over both transports; this is discovery validation, not browser-operation or Browser Run lifecycle verification. Cloudflare owns Browser Run acquisition, provider session identifiers, quotas and inactivity expiry. See [Browser execution direction](BROWSER_EXECUTION_DIRECTION.md) for the authoritative architecture decision, experiment history, observed limitations and pending lifecycle verification.

## Developer flow

1. Open or update a PR and wait for GitHub to calculate a clean prospective merge commit.
2. Comment `/preview` and wait for the build, deployment and smoke workflow.
3. Use the PR-specific Preview URL to verify the application, APIs, capabilities and assets with synthetic data.
4. Connect an MCP client to `/mcp` or, when required, `/sse`. Treat successful discovery as separate from browser-operation verification.
5. Close the PR to trigger managed Preview cleanup.

Local Playwright E2E retains Preview project composition but uses the standard application Worker because local Wrangler does not provide Cloudflare's remote Browser binding. Deployed Preview uses the MCP-enabled Worker.
