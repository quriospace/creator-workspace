# Idea Garden — progress

## Current state
The app is implemented and running in the Cloudflare branch preview. Supabase anonymous Auth and Turnstile CAPTCHA are configured for the development project and preview build. A tag-only release request is included in the workspace PR; the app is not yet selected for the public portfolio.

## Version
0.1.0 — release requested; tag is created only after the request reaches `main`.

## Implemented
- React + TypeScript + Vite app with create, edit, stage changes and delete flows.
- Supabase session restoration and per-user record persistence.
- Turnstile-protected anonymous sign-in with one temporary identity per browser session.
- Loading, empty, setup and error states.
- Shared workspace data contract and RLS ownership/membership policies.
- Development schema migrations, RLS helper ACL hardening and event-trigger smoke test.
- Synthetic two-user RLS regression test passed.

## Live development verification
- Two anonymous Auth identities and two Idea Garden memberships are present.
- One saved Garden record was present at the latest database audit, owned by one identity.
- Creator reports testing the app in two browsers. Complete one final cross-browser check with a distinct record in each browser, then verify each browser sees only its own record.
- RLS policies inspected: record read/insert/update/delete require the current user to own the record and hold app membership; membership self-enrollment requires an anonymous JWT and an enabled demo app.
- Security advisor warnings for anonymous-access policies are expected to require careful review because anonymous Auth users use the `authenticated` role. No evidence of cross-user access was observed in the policy definitions, but the real-browser isolation check remains outstanding.
- Performance advisor reports only the expected unused membership lookup index.
- Latest full GitHub Actions validation on the current PR head remains outstanding.

## Next
1. Complete the two-browser record isolation check.
2. Run GitHub Actions → Validate workspace on the final PR head.
3. Review the PR description and final file diff.
4. After merge, confirm the immutable `project/idea-garden/v0.1.0` tag was created.
5. Keep the app off the public portfolio until a separate public-release decision, adult review, abuse/cleanup plan and production configuration are complete.
