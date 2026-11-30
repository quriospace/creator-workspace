# Demo access verification record

Run checks only against the development project with invented test identities.

## Confirmed
- [x] Idea Garden is registered with demo access enabled in the development workspace.
- [x] Two distinct anonymous Auth identities and two Idea Garden memberships exist.
- [x] Supabase anonymous sign-in and Turnstile CAPTCHA are configured for the development preview.
- [x] The owner manually tested the demo in two separate browser sessions.
- [x] The Playwright two-context test verifies separate browser sessions see only their own records across reloads. It mocks the Supabase HTTP boundary and is not a live database test.
- [x] The synthetic two-user SQL test covers record ownership, disabled-app enrollment and cross-user update denial.
- [x] The event-trigger smoke test passed.
- [x] Supabase advisors were reviewed. Anonymous-policy warnings require careful review; the membership lookup index is currently unused.

## Verification boundaries
- Browser isolation coverage is deterministic UI coverage using a mocked Supabase API.
- The event-trigger and synthetic two-user SQL checks were run separately against the development database; they are not part of GitHub Actions.
- No pgTAP schema test is kept in the active test suite because its execution was not verified.
- Re-run only the relevant checks when the related UI, migration or RLS policy changes.

## Policy expectations
- Demo self-enrollment is allowed only for an anonymous identity and an app with both `is_enabled=true` and `demo_enabled=true`.
- Non-anonymous authenticated users cannot use the demo self-enrollment policy.
- Unauthenticated `anon` cannot read or write app data.
- Record read/insert/update/delete operations require the current Auth user to own the record and hold membership in that app.
