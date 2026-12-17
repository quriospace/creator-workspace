# Browser verification — Idea Garden

Use an isolated browser context and synthetic data only.

## Core interactions

1. Open the deployed application and confirm the initial loading/empty state.
2. Complete the normal Turnstile-protected anonymous sign-in.
3. Create an invented idea and confirm it appears.
4. Edit the title/description, change its stage, delete it, and reload to confirm persistence.
5. Use a second independent browser context and confirm it cannot see the first user's records.
6. Check a narrow viewport and inspect console errors and failed requests.

## Learning Assistant

1. After signing in, confirm the Learning Assistant reports Available.
2. Ask a generic educational question and a contextual follow-up.
3. Request practice questions and confirm the answer is complete and learner-facing.
4. Use New chat and confirm the visible transcript resets; refresh and confirm chat history is not persisted.
5. Confirm unauthenticated requests to the Learning Assistant endpoint are rejected.

## Verification boundaries

- Existing Playwright isolation tests mock Supabase HTTP requests; they do not replace live RLS verification.
- Live anonymous sign-in requires the configured Development Supabase project and Turnstile. Do not bypass CAPTCHA or use Production resources.
- Live model checks call Cloudflare Workers AI and are manual; automated tests must use deterministic fake providers.
- AI-specific rate limits, cost controls and a kill switch are not yet implemented. Keep testing supervised and use synthetic prompts.
