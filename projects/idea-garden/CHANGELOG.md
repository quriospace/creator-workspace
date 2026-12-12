# Changelog

## 0.2.0 — AI capability demo
- Added the independently versioned AI capability and its shared client to Idea Garden.
- Added a full-width conversational AI demo using the shared capability client, with a scrollable message thread, follow-up context, suggested prompts and a new-chat action.
- Kept the visible conversation in browser memory and sent only bounded recent turns as context; the capability does not persist chat history.
- Added concise learner-facing response guidance, bounded output and availability/loading/error states. The shared capability now treats prior assistant turns as untrusted data and removes recognisable internal annotations from returned output. Production AI remains disabled; the Preview environment enables the capability.

- Enabled the shared platform Turnstile gate for project pages and project APIs.
- Declared anonymous login as enabled and email/password login as disabled; added Supabase Data v1.1.0 helpers with independently gated email/password, OAuth and anonymous login.

## 0.1.0 — Release requested
- Added Idea Garden as a full-stack sample app for the creator workspace kit.
- Demonstrates per-visitor anonymous demo identity, Turnstile CAPTCHA, Supabase persistence and RLS-protected CRUD.
- Added capability metadata, development migrations and synthetic two-user RLS checks.
- Added a Playwright two-context isolation test for independent browser sessions, create/read privacy and reload persistence. The browser test mocks the Supabase HTTP boundary; database RLS is covered separately by SQL tests.
- Added a tag-only release request. The release tag will be created when the request is merged to `main`; the project is not selected for the public portfolio.
- Fresh full GitHub Actions validation remains outstanding.
