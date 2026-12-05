# Idea Garden — progress

## Current state
The 0.2.0 change demonstrates the independently versioned `ai` capability through the shared client. AI remains disabled by default; Preview confirms route composition and reports unavailable without invoking inference.
The app is implemented and running in the Cloudflare branch preview. Supabase anonymous Auth and Turnstile CAPTCHA are configured for the development project and preview build. A tag-only release request is included in the workspace PR; the app is not selected for the public portfolio.

## Version
0.2.0 — release requested; tag is created only after the request reaches `main`.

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
- Latest full GitHub Actions validation on the current PR head remains outstanding.

## Next
1. After merge, verify the capability and project immutable release tags.
2. Verify the main-branch Production workflow triggered by the Worker configuration change and inspect the deployment result.
3. Verify runtime health and the AI status route in PR Preview; inference remains disabled until an explicit, protected enablement decision.
4. Keep Idea Garden off the public portfolio until separate publication, backend, abuse-control and production-configuration review.

1. Run the updated Playwright suite and full GitHub Actions validation on the final PR head.
2. Review the PR description and final file diff.
3. After merge, confirm the immutable `project/idea-garden/v0.1.0` tag was created.
4. Keep the app off the public portfolio until a separate public-release decision, trusted-adult review, abuse/cleanup plan and production configuration are complete.
