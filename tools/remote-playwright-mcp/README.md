# Remote Playwright MCP

This directory contains an optional, separately deployed browser MCP service for a workspace. It gives an eligible MCP client a hosted browser for interactive inspection of a deployed project Preview without starting a local browser, local Node server, or local STDIO MCP process.

## Architecture

- **Dedicated Worker:** `creator-workspace-playwright-mcp`; it does not share the portfolio Worker's deployment or runtime.
- **Browser Run:** Cloudflare's Browser Run binding provides the remote browser.
- **Durable Object:** the Playwright MCP agent uses a SQLite-backed Durable Object for MCP sessions.
- **Transport:** Streamable HTTP at `/mcp`.
- **Authentication:** Cloudflare Access Managed OAuth is the front door. The Worker independently verifies the Access JWT signature, issuer, audience, expiry and exact allowed email before forwarding an MCP request.
- **Tool scope:** core browser interaction, tab management and wait utilities. File uploads, PDF generation, browser history and vision tools are not enabled.

The server is intentionally not public-anonymous. It returns an error when identity configuration is missing, and rejects requests without a valid Access JWT or from an email other than `ALLOWED_EMAIL`.

## Deploy

Deployment is deliberately manual and separate from portfolio builds and PR Preview workflows.

1. Review and merge the kit PR that introduces this capability.
2. In the consumer repository, configure a dedicated GitHub Actions secret named `BROWSER_MCP_CLOUDFLARE_API_TOKEN`. Use a narrowly scoped token for this Worker; do not reuse a production deployment token. The token needs the permissions required to deploy the Worker and use Browser Run (Workers Scripts Edit, Browser Rendering Edit, and Account Settings Read, subject to Cloudflare's current token UI).
3. Confirm the repository variable `CLOUDFLARE_ACCOUNT_ID` is set.
4. In GitHub Actions, run **Deploy remote Playwright MCP** from `main`. This deploys only the Worker in this directory. It does not deploy the portfolio or any project.
5. In Cloudflare Zero Trust, create an Access **MCP server** application for the new Worker hostname, and add an Allow policy for the exact email that will use the service. Enable **Managed OAuth** in the application's advanced settings. Keep the Worker hostname protected; do not add a bypass policy.
6. In the Worker's Settings → Variables, set these values from the Access application:
   - `TEAM_DOMAIN`: your Cloudflare Access team domain, for example `https://your-team.cloudflareaccess.com`.
   - `POLICY_AUD`: the Access application's Application Audience (AUD) tag.
   - `ALLOWED_EMAIL`: the exact email address allowed to use this MCP service.
7. Confirm the Access application protects the Worker hostname used by the client. Do not leave an alternate unprotected route or hostname enabled.

The first deployment is not usable until Access and all three Worker variables are configured. This is intentional: the Worker fails closed with HTTP 503 until identity settings exist.

## Preview deployment

The isolated preview Worker is deployed independently from the portfolio's existing `/preview` command and PR Preview workflow.

1. Configure the repository secret `BROWSER_MCP_CLOUDFLARE_API_TOKEN` with a dedicated, narrowly scoped Cloudflare token. The workflow also uses the existing repository variable `CLOUDFLARE_ACCOUNT_ID`.
2. After the **Deploy Browser MCP PR preview** workflow has been merged into the repository's default branch, wait for **Validate remote Playwright MCP** to pass for the target PR commit. The command works on an open PR and can also be used on a merged PR to bootstrap or re-deploy the isolated preview Worker.
3. Add the exact PR comment `/browser-mcp-preview`. Only the PR owner or a collaborator can trigger it.
4. The workflow downloads the validated bundle for that exact PR commit and deploys it to the separate Worker `creator-workspace-playwright-mcp-preview`. It does not check out or execute PR-controlled deployment scripts while the Cloudflare token is available.
5. Configure a Cloudflare Access application for the preview Worker hostname and set the Worker's three identity variables before connecting an MCP client.

This command is deliberately distinct from `/preview`, which deploys the project/application Preview. The Browser MCP preview command deploys only the remote browser MCP Worker.

**Bootstrap limitation:** GitHub runs `issue_comment` workflows from the default branch. Therefore this slash command cannot deploy PR #9 before the workflow itself has been merged. Once merged, it is available for subsequent open PRs. Do not work around this by exposing the Cloudflare token to a pull-request-controlled workflow or by applying the old `deploy-mcp-preview` label.

The preview endpoint is reported as a workflow comment after deployment. The Worker remains fail-closed (HTTP 503) until its Cloudflare Access application and identity variables are configured.

## Connect an MCP client

Use the deployed endpoint:

```text
https://<worker-name>.<account-subdomain>.workers.dev/mcp
```

Choose OAuth authentication in the MCP client. Cloudflare Access Managed OAuth should open the normal sign-in and consent flow. Do not disable authentication or make the endpoint anonymous to work around a client that cannot complete OAuth.

ChatGPT custom MCP availability and write-capable tool access depend on the current account or workspace plan and its administrator settings. Check the current ChatGPT custom MCP requirements before attempting the connection. If the account cannot connect to a protected remote MCP server, leave this Worker protected and use an eligible MCP client instead.

## Verify

After connecting:

1. Confirm the client discovers the browser tools.
2. Navigate to a harmless public test page and inspect its page snapshot.
3. Navigate to a known project Preview URL and inspect the page title, visible controls and browser console/network information.
4. Use read-only inspection first. Browser interaction tools can change the page being inspected; do not submit forms, change account settings or enter personal data during the initial connection test.
5. Confirm that a request without a valid Access JWT is rejected, and that a valid token for a different email is rejected.

The repository CI checks TypeScript, authentication behaviour with locally generated test keys, and the Worker bundle. These checks do not prove that a Cloudflare deployment, Access application, Browser Run binding or ChatGPT connection has been configured successfully.

## Configuration and compatibility

- The Worker has its own `wrangler.jsonc`, dependencies and Durable Object migration. Do not add these bindings to the portfolio Worker's configuration.
- `no_websocket_standard_binary_type` is required by the currently pinned Cloudflare Playwright MCP dependency's Browser Run WebSocket handling. Revisit this flag when upgrading that dependency.
- Keep the dependency version pinned. Review upstream package and Cloudflare compatibility notes before upgrading.
- The Browser Run binding may incur usage under the Cloudflare account's current plan and limits. Review current pricing and limits before enabling it.
- The endpoint can browse public websites. Only connect trusted MCP clients, keep Access restricted to the intended user, and use synthetic data in project Previews.
