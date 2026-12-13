# Idea Garden — progress

## Current state
The app is implemented and running in the Cloudflare branch preview. Supabase anonymous Auth and Turnstile CAPTCHA are configured for the development project and preview build. The project now pins the `supabase-data@1.1.0` capability release and is not selected for the public portfolio.

## Version
0.1.1 — tag-only release requested; tag creation is handled after the request reaches `main`.

## Implemented
- React + TypeScript + Vite app with create, edit, stage changes and delete flows.
- Supabase session restoration and per-user record persistence.
- Turnstile-protected anonymous sign-in with one temporary identity per browser session.
- Loading, empty, setup and error states.
- Shared workspace data contract and RLS ownership/membership policies.
- Development schema migrations, RLS helper ACL hardening and event-trigger smoke test.
- Synthetic two-user RLS regression test passed.
- Added Playwright coverage using two independent browser contexts and isolated Auth sessions. The test creates one idea per context, verifies cross-context invisibility, reloads both contexts and verifies persistence.

## Verification boundaries
- The Playwright isolation test mocks the Supabase HTTP boundary. It verifies app-level session scoping, UI CRUD and reload behavior deterministically; it does not claim to exercise the live Supabase service.
- Database isolation is covered separately by the synthetic two-user RLS test and policy review.
- Two real anonymous Auth identities and two Idea Garden memberships are present in the development project; one saved Garden record was present at the latest database audit.
- Live CAPTCHA-protected sign-in is not automated by the current Playwright test. A true live-backend browser test would need a dedicated test Auth/CAPTCHA setup, not a bypass in the public preview.
- Full GitHub Actions validation is pending on the updated PR head.

## Next
1. Complete GitHub Actions validation on the final PR head.
2. Review the PR description and final file diff.
3. After merge, confirm the immutable `project/idea-garden/v0.1.1` tag was created.
4. Keep the app off the public portfolio until a separate public-release decision, abuse/cleanup plan and production configuration are complete.
