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

## AI chat scenarios
1. After opening a demo session, confirm the full-width AI chat reports availability.
2. Ask an initial educational question and confirm the learner message and AI response appear as separate messages.
3. Ask a follow-up that refers to the prior answer; confirm the response uses the conversation context rather than treating it as a new unrelated question.
4. Send several turns, confirm the thread remains scrollable, and start a new chat. Confirm the visible history and follow-up context are cleared.
5. Check loading, unavailable and failed-request states. The visible transcript is browser-session memory only; the server does not persist it and only the recent context fitting 4,000 characters is sent.

## Debugging and limits
- Reproduce a reported issue using the smallest relevant scenario before changing code.
- After a fix, repeat the reproduction steps and check adjacent behaviour that could regress.
- The maintained E2E isolation spec mocks Supabase HTTP calls. It validates frontend behaviour against the mock boundary, not the live Supabase service.
- Live anonymous sign-in requires the configured CAPTCHA and Development service. Do not bypass CAPTCHA or point tests at Production.
- Use synthetic ideas only. Report separately whether browser interaction, mocked Playwright tests and live backend checks were actually performed.
