# Changelog

## 0.1.1 — Release requested
- Pin the project to the publishable `supabase-data@1.1.0` capability release.
- Align the independently buildable package dependency with the capability version.
- Keep the project out of the public portfolio; this is a tag-only project release.

## 0.1.0 — Release requested
- Added Idea Garden as a full-stack sample app for the creator workspace kit.
- Demonstrates per-visitor anonymous demo identity, Turnstile CAPTCHA, Supabase persistence and RLS-protected CRUD.
- Added capability metadata, development migrations and synthetic two-user RLS checks.
- Added a Playwright two-context isolation test for independent browser sessions, create/read privacy and reload persistence. The browser test mocks the Supabase HTTP boundary; database RLS is covered separately by SQL tests.
- Added a tag-only release request. The release tag will be created when the request is merged to `main`; the project is not selected for the public portfolio.
- Fresh full GitHub Actions validation remains outstanding.
