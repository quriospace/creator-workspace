# Changelog

## 0.3.0 — Independent application lifecycle
- Removed runtime imports of the private Supabase Data and Learning Assistant capability packages; Idea Garden now owns its Supabase data adapter and authenticated Learning Assistant Worker endpoint.
- Added an application lifecycle entry point and an independent Cloudflare Worker configuration. The platform orchestrates application hooks and owns deployment execution.
- Standardized the application build output on its portable Vite `dist/` artifact; platform code is not included in the deployed application runtime.

## 0.2.0 — Learning Assistant integration
- Added the independently versioned Learning Assistant domain capability, backed by AI Inference, and consumed it through the shared Learning Assistant client.
- Added a full-width conversational AI demo using the shared capability client, with a scrollable message thread, follow-up context, suggested prompts and a new-chat action.
- Kept the visible conversation in browser memory and sent only bounded recent turns as context; the capability does not persist chat history.
- Preserved concise learner-facing response guidance, bounded output, trusted educational safety instructions and availability/loading/error states in Learning Assistant. The domain capability uses AI Inference's role-based message contract; learner messages and prior turns remain untrusted user content. Production AI remains disabled; shared Turnstile protection applies to Preview capability APIs.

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
