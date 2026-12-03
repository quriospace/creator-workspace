# Remote Playwright MCP

This directory contains an optional, separately deployed MCP service for a workspace. It supports a public diagnostic-only mode for connection testing and an Access-protected browser mode for inspecting deployed project Previews.

## Architecture

- **Dedicated Worker:** its name is derived as `<cloudflare_worker_prefix>-playwright-mcp` from `kit/manifest.json`. The repository that triggers deployment does not determine the name.
- **Browser Run:** Cloudflare's Browser Run binding provides the remote browser.
- **Durable Objects:** separate Durable Object classes serve the browser MCP and diagnostic-only MCP endpoints.
- **Transport:** Streamable HTTP at `/mcp`.
- **Diagnostic mode:** exposes only a harmless `ping` tool. It does not initialize or expose browser-control tools.
- **Browser mode:** uses Cloudflare Access JWT validation in the Worker and restricts browser requests to the configured account-specific `workers.dev` domain.
- **Tool scope:** core browser interaction, tab management and wait utilities. File uploads, PDF generation, browser history and vision tools are not enabled.

## Configuration

The deployment workflow reads these GitHub Actions repository variables:

| Variable | Default | Purpose |
|---|---|---|
| `MCP_AUTH_MODE` | `none` | `none` for diagnostic mode or `access` for Access-protected requests |
| `MCP_BROWSER_ENABLED` | `false` | Enables the browser MCP tools only when set to `true` |
| `MCP_ALLOWED_WORKERS_DEV_DOMAIN` | unset | Account-specific domain, e.g. `account.workers.dev`, used for the browser request allowlist |

The worker prefix is configured in `kit/manifest.json`:

```json
{
  "cloudflare_worker_prefix": "creator-workspace"
}
```

A consumer repository should replace the generic example prefix with its own stable prefix. The deployment workflow validates it and derives the Worker name. Do not set the Worker name manually in the workflow.

### Safe mode combinations

| Authentication | Browser tools | Behaviour |
|---|---|---|
| `none` | `false` | Public diagnostic MCP endpoint; only `ping` is exposed |
| `access` | `false` | Access-protected diagnostic MCP endpoint |
| `access` | `true` | Access-protected browser MCP endpoint |
| `none` | `true` | Rejected by configuration validation |

The defaults deliberately allow a public connection test without exposing browser control. Do not change to browser mode until Access is configured.

## Deploy

Deployment is manual and separate from portfolio builds and PR Preview workflows.

1. Review and merge the kit PR that introduces this capability.
2. In the consumer repository, configure the dedicated GitHub Actions secret `BROWSER_MCP_CLOUDFLARE_API_TOKEN`. Use a narrowly scoped deployment token; do not reuse a production deployment token.
3. Confirm the repository variable `CLOUDFLARE_ACCOUNT_ID` is set.
4. In `kit/manifest.json`, set `cloudflare_worker_prefix` to the creator's stable prefix.
5. Leave `MCP_AUTH_MODE` and `MCP_BROWSER_ENABLED` unset for the initial diagnostic-only deployment. The workflow defaults them to `none` and `false`.
6. Run **Deploy remote Playwright MCP** from `main`. The workflow reads the creator prefix, derives the Worker name, validates the selected mode, and deploys only this Worker. It does not deploy the portfolio or any project.

The deploy command uses Wrangler's `--keep-vars` so Access identity variables configured in the Cloudflare dashboard are not accidentally removed by later deployments.

## Connect ChatGPT for the initial test

Use the deployed endpoint:

```text
https://<worker-name>.<account-subdomain>.workers.dev/mcp
```

Choose **No authentication** in the MCP connection settings while the Worker is in its default diagnostic-only mode. Confirm that ChatGPT connects and discovers the `ping` tool. Calling it should return a short pong response. No browser is started and no browser-control tools are exposed in this mode.

ChatGPT custom MCP availability depends on the current account plan and workspace settings. A successful Worker deployment alone does not prove ChatGPT can connect.

## Enable browser tools later

Only after the diagnostic connection test:

1. Enable Cloudflare Access for the Worker hostname and create an Access application/policy allowing only the intended account identity. Enable Managed OAuth for the MCP endpoint.
2. In the Worker's Settings → Variables, configure `TEAM_DOMAIN`, `POLICY_AUD`, and `ALLOWED_EMAIL` for the Access application.
3. In GitHub Actions repository variables, set:
   - `MCP_AUTH_MODE=access`
   - `MCP_BROWSER_ENABLED=true`
   - `MCP_ALLOWED_WORKERS_DEV_DOMAIN=account.workers.dev` using the account's actual workers.dev domain.
4. Run the deployment workflow again. The Worker validates the Access JWT itself before serving browser tools.

Do not use `MCP_AUTH_MODE=none` with browser tools enabled. The Worker rejects that combination even if the workflow validation is bypassed.

## Browser host restriction

The browser configuration uses the Cloudflare Playwright MCP request interceptor with an allowlist for the account root and its Worker subdomains. This is an application-level browser request filter, not a complete network firewall or guarantee of isolation from every possible network path. External fonts, APIs, images and other third-party resources will be blocked when the allowlist is active. Keep using synthetic data and do not treat this as a substitute for authentication or careful Preview data handling.

## Verify

For the initial diagnostic-only connection:

1. Confirm ChatGPT discovers only the `ping` tool.
2. Call `ping` and confirm it returns pong.
3. Confirm browser tools are not listed.

After enabling browser mode with Access:

1. Confirm an unauthenticated request is rejected.
2. Confirm a user outside the Access allow policy is rejected.
3. Navigate only to a known project Preview under the configured Workers domain.
4. Start with read-only inspection. Do not submit forms, change account settings or enter personal data during the initial browser test.

The repository CI checks TypeScript, Access JWT validation using locally generated test keys, runtime configuration, and the Worker bundle. These checks do not prove that a Cloudflare deployment, Access application, Browser Run binding or ChatGPT connection is configured successfully.

## Compatibility

- Keep the Cloudflare Playwright MCP dependency pinned. Review upstream package and Cloudflare compatibility notes before upgrading.
- The Worker has its own Wrangler configuration, dependencies and Durable Object migrations. Do not add these bindings to the portfolio Worker's configuration.
- `no_websocket_standard_binary_type` is required by the pinned Cloudflare Playwright MCP dependency's Browser Run WebSocket handling. Revisit this flag when upgrading that dependency.
- Browser Run may incur usage under Cloudflare's current plan and limits. Review current pricing and limits before enabling browser mode.
