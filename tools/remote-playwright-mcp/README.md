# Remote Playwright MCP

This directory contains an optional, separately deployed MCP service for remote browser automation from a ChatGPT development session.

## Architecture

- **Dedicated Worker:** its name is derived as `<cloudflare_worker_prefix>-playwright-mcp` from `kit/manifest.json`.
- **Browser Run:** Cloudflare's Browser Run binding provides the remote browser.
- **Durable Objects:** separate classes serve browser MCP and diagnostic-only MCP.
- **Transport:** Streamable HTTP at `/mcp`.
- **Diagnostic mode:** exposes a harmless `ping` tool and does not start a browser.
- **Browser mode:** exposes the Playwright MCP tools for remote inspection and validation.
- **Tool scope:** core navigation and interaction, tab management, wait utilities, Playwright test generation, and coordinate-based vision interaction. The pinned Cloudflare package does not expose the newer network-mocking or browser-storage capability groups.

## Configuration

The deployment workflow uses these repository variables:

| Variable | Purpose |
|---|---|
| `REMOTE_BROWSER_ACCESS_TEAM_DOMAIN` | Cloudflare Access team issuer URL; required in `access` mode |
| `REMOTE_BROWSER_ACCESS_POLICY_AUD` | Access application audience tag; required in `access` mode |
| `REMOTE_BROWSER_ACCESS_ALLOWED_EMAIL` | Exact email allowed by the Worker; required in `access` mode |
| `CLOUDFLARE_WORKERS_DEV_SUBDOMAIN` | Account's `workers.dev` subdomain, used to build the MCP endpoint for post-deploy smoke testing |

The workflow dispatch inputs select the deployment mode for each run:
- **Authentication mode:** `none`, `bearer` or `access` (default: `none`).
- **Browser enabled:** `true` or `false` (default: `false`).

These explicit inputs intentionally take precedence over any legacy `REMOTE_BROWSER_AUTH_MODE` or `REMOTE_BROWSER_ENABLED` repository variables, so a manual deployment can restore anonymous browser mode without changing persistent repository settings. Access mode still reads its three Access configuration variables listed above.

Bearer mode requires the GitHub Actions repository secret `REMOTE_BROWSER_BEARER_TOKEN`. It must be at least 32 characters and is installed as a Cloudflare Worker secret during deployment. Never put the token in a repository variable, manifest, source file or chat message.

The existing deployment secret `REMOTE_BROWSER_CLOUDFLARE_API_TOKEN` and repository variable `CLOUDFLARE_ACCOUNT_ID` are still required to deploy the Worker.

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

Authentication and browser availability are deliberately independent. The default manual deployment is `none` + `false`, exposing diagnostics only. Enabling browser tools requires explicitly selecting `true`; in `none` mode this deliberately creates a public browser endpoint. No authentication provider is mandatory.

**Trade-off:** a public browser endpoint can be discovered and used by anyone who finds it. That can consume Browser Run resources, create unexpected costs, and allow third parties to navigate public websites through the browser. Use synthetic/non-sensitive test data, avoid signing into personal accounts, and monitor usage. Switch to bearer or Access authentication if this becomes a concern. The project can still test the capability without first implementing a full identity system.

## Deploy

Deployment is manual and separate from portfolio builds and PR Preview workflows.

1. Merge the kit change through the normal review process.
2. Configure `REMOTE_BROWSER_CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_WORKERS_DEV_SUBDOMAIN` as repository secrets/variables. The subdomain is the account's `workers.dev` prefix, not the full hostname.
3. Set the consumer's `cloudflare_worker_prefix` in `kit/manifest.json`.
4. Run **Deploy remote Playwright MCP** from `main`, selecting the intended authentication mode and browser-enabled value. To restore the current public browser setup, choose `none` and `true`.
5. For Access mode, also configure the `REMOTE_BROWSER_ACCESS_TEAM_DOMAIN`, `REMOTE_BROWSER_ACCESS_POLICY_AUD` and `REMOTE_BROWSER_ACCESS_ALLOWED_EMAIL` repository variables.

The workflow deploys only this Worker. It does not deploy the portfolio or any project. In bearer mode it installs the token using Wrangler's Worker-secret mechanism after deploying the Worker, then validates the secret-list response through a separate script. The secret value is never displayed or passed as a plain-text Worker variable. A failure in either operation fails the workflow.

The workflow then connects to the live endpoint using the official MCP TypeScript client. In bearer mode, it first sends requests with no Authorization header and with an incorrect bearer token, requiring HTTP 401 for both, then verifies that the configured token can initialize MCP. Diagnostic mode checks tool discovery and calls `ping`. Browser mode requires core, tab, wait, testing and vision tools to be discovered, then performs a real navigation to `https://example.com` and captures a screenshot. The smoke test fails unless the capture response contains a non-empty image content block with an `image/*` MIME type; a successful tool response without image bytes is not accepted. This verifies more than MCP initialization, though it does not replace a project-specific end-to-end test.

## Connect and test

The endpoint is:

```text
https://<worker-name>.<account-subdomain>.workers.dev/mcp
```

For diagnostic mode, choose **No authentication** in the MCP client and verify that `ping` is available.

For bearer mode, configure the MCP client to send an HTTP Authorization header:

```text
Authorization: Bearer <your-token>
```

Use the MCP client's API-key/bearer authentication option if available. Client support for custom bearer credentials varies, so verify that the client actually sends the header before diagnosing the Worker.

For public browser mode, choose **No authentication** and verify the browser tools are discovered. Start with read-only inspection of a known project Preview.

### Verified client compatibility

**Observed on 2026-12-04:** a custom MCP connection to this Worker was successfully added and used from a ChatGPT Free account with `auth=none` and `browser=true`. The connected session discovered the browser tools, navigated to `https://example.com`, and returned page content/accessibility information.

This is direct evidence that a custom remote browser MCP connection can work from the tested Free account; it is not merely an inference from a successful Worker deployment. The test did not establish that every browser tool, screenshot image output, or every Free account/workspace configuration is supported. Account-plan capabilities and workspace controls can change, so treat this as a dated compatibility observation rather than a permanent product guarantee.

ChatGPT custom MCP availability and supported authentication methods depend on the current account plan and workspace settings. A successful Worker deployment alone does not prove the client can connect.

## Optional Cloudflare Access

Access remains supported, but is not required. To use it:

1. In Cloudflare Zero Trust, create an Access application for the exact MCP Worker hostname (for example, `<worker-name>.<account-subdomain>.workers.dev`) using the self-hosted application type.
2. Add an Allow policy for the intended user identity. Keep the policy narrow; the Worker additionally checks the exact email configured below.
3. Copy the team domain/issuer URL from the Zero Trust dashboard (for example, `https://<team-name>.cloudflareaccess.com`) into the GitHub Actions repository variable `REMOTE_BROWSER_ACCESS_TEAM_DOMAIN`.
4. Copy the application's AUD tag from its overview into `REMOTE_BROWSER_ACCESS_POLICY_AUD`.
5. Set `REMOTE_BROWSER_ACCESS_ALLOWED_EMAIL` to the exact email address permitted by the Worker.
6. Select `access` in the deployment workflow; set browser-enabled to `true` if browser tools are wanted.
7. Run the deployment workflow. It validates that all three variables are present and deploys them as Worker variables.

To verify configuration, confirm the Access application hostname and Allow policy in the dashboard, then connect using an MCP client that completes the Cloudflare Access login. The Worker validates the Access JWT issuer, audience, signature and exact email before serving diagnostics or browser tools. The deployment workflow cannot perform an interactive user login, so Access-mode live client verification remains a manual post-deployment check.

## Verify

CI checks TypeScript, configuration, bearer-token verification, Access JWT validation using locally generated test keys, and the Worker bundle. The post-deployment smoke test additionally checks live MCP tool discovery and, in browser mode, a navigation plus screenshot capture.

These checks do not prove that a ChatGPT connection or project-specific workflow is configured successfully.

The browser no longer has a mandatory account-specific host allowlist. This allows navigation to project previews and sites that use external assets, but it is not a network isolation boundary. Treat the remote browser as a real browser with the permissions of the configured authentication mode.

## Compatibility

- Keep the Cloudflare Playwright MCP dependency pinned. Cloudflare documents version `0.0.6` as aligned with upstream Playwright MCP `0.0.30`; its capability set differs from newer upstream releases. In this version, testing is enabled with `capabilities`, while vision is a separate `vision: true` option. Network mocking and browser storage tools are not available.
- The Worker has its own Wrangler configuration, dependencies and Durable Object migrations. Do not add these bindings to the portfolio Worker's configuration.
- `no_websocket_standard_binary_type` is required by the pinned dependency's Browser Run WebSocket handling. Revisit this flag when upgrading that dependency.
- Browser Run may incur usage under Cloudflare's current plan and limits. Review current pricing and limits before enabling browser mode.
