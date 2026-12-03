# Remote Playwright MCP

This directory contains an optional, separately deployed MCP service for remote browser automation from a ChatGPT development session.

## Architecture

- **Dedicated Worker:** its name is derived as `<cloudflare_worker_prefix>-playwright-mcp` from `kit/manifest.json`.
- **Browser Run:** Cloudflare's Browser Run binding provides the remote browser.
- **Durable Objects:** separate classes serve browser MCP and diagnostic-only MCP.
- **Transport:** Streamable HTTP at `/mcp`.
- **Diagnostic mode:** exposes only a harmless `ping` tool; it does not start a browser.
- **Browser mode:** exposes the Playwright MCP tools for remote inspection and validation.
- **Tool scope:** core browser interaction, tab management and wait utilities. File uploads, PDF generation, browser history and vision tools are not enabled.

## Configuration

The deployment workflow reads these GitHub Actions repository variables:

| Variable | Default | Purpose |
|---|---|---|
| `MCP_AUTH_MODE` | `none` | `none`, `bearer` or `access` |
| `MCP_BROWSER_ENABLED` | `false` | Set to `true` to expose remote browser tools |

Bearer mode also requires the GitHub Actions repository secret `MCP_BEARER_TOKEN`. It must be at least 32 characters and is installed as a Cloudflare Worker secret during deployment. Never put the token in a repository variable, manifest, source file or chat message.

The existing deployment secret `BROWSER_MCP_CLOUDFLARE_API_TOKEN` and repository variable `CLOUDFLARE_ACCOUNT_ID` are still required to deploy the Worker.

The worker prefix is configured in `kit/manifest.json`. A consumer repository should set its own stable prefix; the deployment workflow derives the Worker name and does not require a manually maintained name.

### Authentication and browser combinations

| Authentication | Browser tools | Behaviour |
|---|---|---|
| `none` | `false` | Public diagnostic endpoint; only `ping` |
| `none` | `true` | Public browser endpoint; useful for initial capability experiments |
| `bearer` | `false` | Bearer-protected diagnostic endpoint |
| `bearer` | `true` | Bearer-protected browser endpoint |
| `access` | `false` | Access-protected diagnostic endpoint |
| `access` | `true` | Access-protected browser endpoint |

Authentication and browser availability are deliberately independent. The default remains `none` + `false`, but no authentication provider is mandatory.

**Trade-off:** a public browser endpoint can be discovered and used by anyone who finds it. That can consume Browser Run resources, create unexpected costs, and allow third parties to navigate public websites through the browser. Use synthetic/non-sensitive test data, avoid signing into personal accounts, and monitor usage. Switch to bearer or Access authentication if this becomes a concern. The project can still test the capability without first implementing a full identity system.

## Deploy

Deployment is manual and separate from portfolio builds and PR Preview workflows.

1. Merge the kit change through the normal review process.
2. Configure `BROWSER_MCP_CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as already required by the deployment workflow.
3. Set the consumer's `cloudflare_worker_prefix` in `kit/manifest.json`.
4. For the initial connection test, leave both MCP variables unset. This deploys diagnostic-only mode.
5. To test public browser capability, set `MCP_BROWSER_ENABLED=true` and leave `MCP_AUTH_MODE=none`.
6. To test bearer authentication, set `MCP_AUTH_MODE=bearer`, set `MCP_BEARER_TOKEN` as a GitHub Actions secret (at least 32 characters), and set `MCP_BROWSER_ENABLED=true` if browser tools are wanted.
7. Run **Deploy remote Playwright MCP** from `main`.

The workflow deploys only this Worker. It does not deploy the portfolio or any project. In bearer mode it installs the token using Wrangler's Worker-secret mechanism after deploying the Worker; the token is never passed as a plain-text Worker variable.

## Connect and test

The endpoint is:

```text
https://<worker-name>.<account-subdomain>.workers.dev/mcp
```

For diagnostic mode, choose **No authentication** in the MCP client and verify that only `ping` is discovered.

For bearer mode, configure the MCP client to send an HTTP Authorization header:

```text
Authorization: Bearer <your-token>
```

Use the MCP client's API-key/bearer authentication option if available. Client support for custom bearer credentials varies, so verify that the client actually sends the header before diagnosing the Worker.

For public browser mode, choose **No authentication** and verify the browser tools are discovered. Start with read-only inspection of a known project Preview.

ChatGPT custom MCP availability and supported authentication methods depend on the current account plan and workspace settings. A successful Worker deployment alone does not prove the client can connect.

## Optional Cloudflare Access

Access remains supported, but is not required. To use it:

1. Configure an Access application and policy for the Worker hostname.
2. Set the Worker's `TEAM_DOMAIN`, `POLICY_AUD` and `ALLOWED_EMAIL` variables.
3. Set `MCP_AUTH_MODE=access`.
4. Set `MCP_BROWSER_ENABLED=true` when browser tools are wanted.
5. Run the deployment workflow.

The Worker validates the Access JWT before serving either diagnostics or browser tools.

## Verify

CI checks TypeScript, configuration, bearer-token verification, Access JWT validation using locally generated test keys, and the Worker bundle. These checks do not prove that a live Worker, Browser Run binding, Access application, bearer credential or ChatGPT connection is configured successfully.

The browser no longer has a mandatory account-specific host allowlist. This allows navigation to project previews and sites that use external assets, but it is not a network isolation boundary. Treat the remote browser as a real browser with the permissions of the configured authentication mode.

## Compatibility

- Keep the Cloudflare Playwright MCP dependency pinned. Review upstream package and Cloudflare compatibility notes before upgrading.
- The Worker has its own Wrangler configuration, dependencies and Durable Object migrations. Do not add these bindings to the portfolio Worker's configuration.
- `no_websocket_standard_binary_type` is required by the pinned dependency's Browser Run WebSocket handling. Revisit this flag when upgrading that dependency.
- Browser Run may incur usage under Cloudflare's current plan and limits. Review current pricing and limits before enabling browser mode.
