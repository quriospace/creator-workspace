# Browser verification guide

This file travels with the project so future coding sessions know how to verify and improve it. Read it before changing browser-visible behaviour. The workspace-wide capability and tool guidance lives in `governance/PLAYWRIGHT.md`.

## Before changing the app
- Inspect the current implementation and run the app using the available local development workflow.
- Open the current UI in an interactive browser when a browser tool is available. Understand the existing page structure and the relevant user journey before editing.
- For a bug report, try to reproduce the reported behaviour first. Record the steps and observed result; do not assume the report or existing code tells the whole story.
- Turn the request into observable outcomes. Choose a small set of checks that directly demonstrate those outcomes.

## After changing the app
- Exercise the changed feature through the UI, not only through source inspection or a successful build.
- Check the expected result, nearby interactions that could be affected, and relevant empty/error/loading states.
- Inspect the layout at a useful desktop and narrow/mobile viewport when layout changes matter.
- Check browser console errors and relevant failed network requests. Check keyboard access and labels/focus for changed controls where appropriate.
- If a check reveals a problem, fix it and repeat the relevant interaction. Continue until the requested behaviour is verified or explain the blocker.
- Avoid broad, unrelated audits; keep verification proportionate to the change.

## Choose the lightest useful method
- Prefer connected Playwright MCP for interactive exploration and debugging.
- If MCP is not connected, use another available browser tool or a focused Playwright CLI script. Check actual availability first; this file and `.mcp.json.example` do not connect a browser by themselves.
- For a small one-off change, direct browser interaction is enough; no test file is needed.
- For a complex task, a temporary script/spec can make several interactions repeatable. Remove it before finishing unless it has ongoing value.
- Add a permanent regression test only for important recurring behaviour, a critical user journey, a security/data-isolation boundary or a bug likely to return. Put maintained Playwright specs in the workspace `tests/e2e/` suite and explain why the test is worth keeping.

## Safe environments and honest reporting
- Prefer local development for fast iteration and a branch Preview for hosted integration checks. Never use Production as a test environment.
- Use invented accounts and synthetic data only. Do not expose credentials, private data or secrets in browser actions, screenshots, traces or logs.
- State which browser/tool and environment were actually used, the actions exercised, observed results, and what remains unverified. A build or typecheck is not proof that the UI works.
- Do not commit temporary screenshots, traces, test data or scripts unless the project has a clear reason to retain them.
