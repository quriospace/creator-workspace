# Browser verification — Idea Garden

Follow the workspace workflow in `governance/PLAYWRIGHT.md` and this project's general `BROWSER_VERIFICATION.md` contract. These scenarios make the expected Idea Garden behaviour concrete; they are interactive session checks, not a demand to add permanent tests for each item.

## Core interaction scenarios
1. Open the app in a fresh browser context and observe the initial loading/empty state.
2. Create an invented idea using the form. Confirm the new item appears with the entered title and content.
3. Change an item's status or complete it. Confirm the visible state updates and remains consistent after reload.
4. Create a second idea and confirm the list renders multiple items without overlapping or losing content.
5. Use a second independent browser context when checking identity isolation. Do not reuse the first context's session or copy its credentials.
6. Check a narrow viewport after layout changes. Confirm the form and idea list remain usable.
7. Inspect console errors and failed requests when a scenario behaves unexpectedly.

## Debugging and limits
- Reproduce a reported issue using the smallest relevant scenario before changing code.
- After a fix, repeat the reproduction steps and check adjacent behaviour that could regress.
- The maintained E2E isolation spec mocks Supabase HTTP calls. It validates frontend behaviour against the mock boundary, not the live Supabase service.
- Live anonymous sign-in requires the configured CAPTCHA and Development service. Do not bypass CAPTCHA or point tests at Production.
- Use synthetic ideas only. Report separately whether browser interaction, mocked Playwright tests and live backend checks were actually performed.


## Learning Assistant Preview verification

Run this only against an explicitly deployed PR Preview. The shared Turnstile gate protects capability APIs; do not bypass it with direct unauthenticated HTTP requests.

1. Open Idea Garden in a fresh browser profile and complete the normal Turnstile-protected anonymous demo sign-in.
2. Confirm the Learning Assistant status indicator reports Available.
3. Ask a generic explanation question (for example, equivalent fractions) and confirm the answer is concise and learner-facing.
4. Ask a contextual follow-up and confirm the recent conversation is used appropriately.
5. Request three practice questions and check that the output is complete, without internal planning text, duplicated sections, empty pipe fields or unrequested code.
6. Use New chat and confirm the visible transcript resets. Refresh the page and confirm the transcript is not restored while the idea records remain available.
7. Check the unavailable/error state if Preview inference is disabled or unavailable. Do not repeatedly retry provider failures.
8. Use only synthetic educational prompts. Do not enter personal details, contact information, credentials or sensitive learner information.

This is a manual live-model check. CI uses deterministic fake providers and does not call a live model. Record any output-quality issue as a reproducible example without including personal information.
