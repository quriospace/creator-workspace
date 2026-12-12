# Changelog

## 0.2.0 — AI capability and project security options

- Added the independently versioned AI capability and its shared client.
- Added the shared Turnstile gate for project pages and project APIs.
- Added explicit project feature settings; anonymous login is enabled for the demo and email/password login remains disabled.
- Updated the Supabase Data client capability to v1.1.0 with independently opt-in authentication helpers.
- Added the independently versioned AI capability and its shared client to Idea Garden.
- Added an AI study panel for explain, summarize, practice and tutor tasks.
- Added unavailable, loading, rate-limit and error states; AI remains disabled by default.
- Explicitly enabled anonymous demo login while keeping email/password login disabled.

## 0.1.0 — Release requested
- Added Idea Garden as a full-stack sample app for the creator workspace kit.
- Demonstrates per-visitor anonymous demo identity, Turnstile CAPTCHA, Supabase persistence and RLS-protected CRUD.
- Added capability metadata, development migrations and synthetic two-user RLS checks.
- Added a Playwright two-context isolation test for independent browser sessions, create/read privacy and reload persistence. The browser test mocks the Supabase HTTP boundary; database RLS is covered separately by SQL tests.
- Added a tag-only release request. The release tag will be created when the request is merged to `main`; the project is not selected for the public portfolio.
- Fresh full GitHub Actions validation remains outstanding.
