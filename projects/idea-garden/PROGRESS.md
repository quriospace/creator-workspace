# Idea Garden — progress

## Current state
Version 0.2.0 adds the shared platform Turnstile gate and explicit project feature settings. The project opts into anonymous demo login and keeps email/password login disabled. AI remains disabled in Production and the project remains unpublished.

## Version
0.2.0 — release requested; tag is created only after the request reaches main.

## Implemented
- React + TypeScript + Vite app with create, edit, stage changes and delete flows.
- Supabase session restoration and per-user record persistence.
- Project-level Turnstile protection for the UI and project APIs.
- Explicit anonymous-login opt-in; email/password login remains disabled.
- Supabase Data v1.1.0 helpers with independently gated email/password and anonymous login.
- Loading, empty, setup and error states.
- Shared workspace data contract and RLS ownership/membership policies.
- Development schema migrations, RLS helper ACL hardening and event-trigger smoke test.
- Synthetic two-user RLS regression test.
- Playwright coverage using two independent browser contexts and isolated Auth sessions.

## Verification boundaries
- The Playwright isolation test mocks the Supabase HTTP boundary. It verifies app-level session scoping, UI CRUD and reload behavior deterministically; it does not claim to exercise the live Supabase service.
- Database isolation is covered separately by the synthetic two-user RLS test and policy review.
- Live CAPTCHA-protected sign-in is not automated by the current Playwright test.
- Turnstile is bot verification, not user authentication. Sensitive data remains protected by Supabase Auth and PostgreSQL RLS.
- Preview deployment requires the configured Development Turnstile sitekey and Worker secrets. Production requires its own Turnstile Worker secrets.
- Full GitHub Actions and deployed Preview verification remain pending on the final PR head.

## Next
1. Configure the Development Turnstile secret and session secret as repository Actions secrets.
2. Run the final project extraction/build, runtime, registry, browser and release validation.
3. Request a fresh PR Preview and verify the challenge, protected project APIs and project UI.
4. After merge, confirm the immutable Supabase Data v1.1.0 and Idea Garden v0.3.0 tags.
5. Keep Idea Garden off the public portfolio until a separate publication and Production configuration decision.
