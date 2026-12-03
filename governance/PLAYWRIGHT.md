# Browser verification and Playwright

Playwright is a workspace capability for both interactive development-time verification and repeatable automated tests. Its primary session-time purpose is to let an AI coding session operate and inspect a running project, validate ad-hoc changes, reproduce bugs and iterate on improvements. It is not a requirement to write a permanent UI test for every change.

## Access options

1. **Playwright MCP (preferred for interactive work):** A connected MCP server lets a session open pages, navigate, click, type, inspect rendered state, capture screenshots, and review browser console/network information. The sample `.mcp.json.example` only describes a possible server configuration; it does not prove that the current ChatGPT session has connected browser access.
2. **Playwright CLI/test runner:** Use `npm run test:e2e` for the maintained suite. A focused temporary Playwright spec can exercise a task that needs repeatable multi-step interaction; remove it after use unless it has lasting regression value.
3. **Other available browser tools:** A session may use another genuinely available browser interaction tool when MCP is unavailable. State which tool was used and do not imply that Playwright MCP was connected.

Check actual tool availability at the start of a task. Repository access, a config file, an installed package or a successful build does not imply that interactive browser access is available.

4. **Hosted remote Playwright MCP:** When local browser tooling is unavailable or intentionally not used, the optional Cloudflare-hosted service can provide a remote browser over authenticated Streamable HTTP. It is a separate Worker and requires Cloudflare Access Managed OAuth. See [Remote Playwright MCP](../tools/remote-playwright-mcp/README.md) for deployment, access controls and client setup. Its isolated PR Worker preview is requested with the exact comment `/browser-mcp-preview`; this is separate from the workspace application's `/preview` command.

## Standard iteration loop

For browser-based projects, follow the project's `BROWSER_VERIFICATION.md`:

1. Inspect the existing app and understand the relevant behaviour before editing.
2. Translate the request into observable outcomes and choose the smallest useful browser checks.
3. Start the app locally where practical. Use a branch Preview when deployment-specific behaviour or a realistic hosted environment matters.
4. Interact with the actual UI: exercise the changed flow, inspect the resulting state and check relevant viewport sizes.
5. Review console errors and failed network requests. Investigate relevant accessibility and keyboard interaction.
6. Fix issues found and repeat the checks until the requested behaviour is verified or a blocker is understood.
7. Report the exact environment, actions and outcomes observed, plus anything not tested.

Do not stop at a successful typecheck/build when the request changes user-visible behaviour. Conversely, do not run an exhaustive browser audit for a tiny change; select checks proportionate to the task.

## Choosing what to keep

- **Direct interactive checks:** Default for small, one-off changes and exploratory debugging. No test file is required.
- **Temporary scripts/specs:** Useful for complex or repeatable task-specific flows. Keep them uncommitted or remove them before finishing unless they prove durable value.
- **Permanent regression tests:** Add selectively for critical user journeys, data/security boundaries, high-risk behaviour, or bugs likely to recur.
- Keep maintained app-specific specs under `tests/e2e/`. Tests that need a live backend must use synthetic accounts and be explicitly gated. Mocked browser tests must not be described as proof of live service behaviour.

## Commands and evidence

- Install root dependencies and Chromium when needed.
- Run `npm run test:e2e` for the maintained workspace suite.
- Use `E2E_BASE_URL=https://your-preview-url npm run test:e2e` to run that suite against a confirmed Worker Preview, when appropriate.
- Prefer local verification during iteration; use a branch Preview for hosted integration checks. Production is not a test environment.
- Use invented accounts and data only. Preview URLs may be public.
- Never claim a test passed unless its output or browser result was observed.
- Save useful traces/screenshots as CI artifacts or task evidence, not committed files by default.
