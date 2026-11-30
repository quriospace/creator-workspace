# Demo access verification checklist

Run only against the development project with invented test identities.

## Confirmed configuration
- [x] `workspace_apps.demo_enabled` is enabled for Idea Garden.
- [x] Two distinct anonymous Auth identities and two Idea Garden memberships exist.
- [x] Supabase anonymous sign-in and Turnstile CAPTCHA are configured for the development preview.
- [x] Synthetic RLS regression checks passed for ownership, disabled-app enrollment and cross-user update denial.
- [x] Event-trigger smoke test passed.
- [x] Supabase advisors reviewed. Anonymous-policy warnings are expected to require careful review; the membership lookup index is currently unused.

## Still required for release readiness
- [ ] In two separate browser contexts, create one unique idea in each browser.
- [ ] Refresh both browsers and confirm each identity can read its own idea.
- [ ] Confirm browser A cannot read, update or delete browser B's record, even when given its record UUID.
- [ ] Confirm each identity can edit, change stage and delete its own idea.
- [ ] Re-run the full GitHub Actions workspace validation on the final PR head.

## Policy expectations
- Demo self-enrollment is allowed only for an anonymous identity and an app with both `is_enabled=true` and `demo_enabled=true`.
- Non-anonymous authenticated users cannot use the demo self-enrollment policy.
- Unauthenticated `anon` cannot read or write app data.
- Record read/insert/update/delete operations require the current Auth user to own the record and hold membership in that app.

A successful UI flow is not proof of isolation. Complete the cross-user checks before any public portfolio release.
