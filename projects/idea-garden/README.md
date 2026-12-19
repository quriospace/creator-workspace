# Idea Garden

A private idea board demonstrating independently versioned capabilities: per-visitor anonymous demo identity, Supabase persistence, row-level security and conversational educational AI.

## Build independently

From this directory, run `npm install`, `npm run typecheck`, and `npm run build`. The build emits a self-contained `dist/` artifact containing the browser UI, `project.json`, and the compiled project API module `server.js`. The workspace assembler consumes this artifact; it does not compile or import this project's source.

The project owns its build command, dependencies, UI, API routes, tests and data adapter. Workspace-only deployment configuration is supplied by the assembler.

## Try the preview

Each browser receives a temporary Supabase identity through CAPTCHA-protected anonymous sign-in. Ideas are private to that identity and persist in that browser's session. Password and OAuth login are disabled.

Use invented ideas only. Anonymous identities cannot be recovered after browser data is cleared or the session is lost. Supabase does not automatically clean up anonymous users, so review cleanup and abuse controls before a public launch.

## Learning Assistant

Version 0.2.0 consumes the `learning-assistant` domain capability, backed by the provider-neutral `ai-inference` technical capability. The chat uses `@creator-workspace/learning-assistant` and supports tutor interactions with bounded recent conversation context.

The visible transcript is held in browser memory only. Conversation history is not persisted by the capability and is not restored after a page refresh. Older turns may fall outside the bounded context window.

Shared Turnstile protection applies to capability APIs. The browser must complete the verified-session flow before AI requests. Preview inference uses trusted Worker configuration; Production AI remains disabled. AI output can be incorrect and should be checked against trusted learning material.

AI-specific rate limiting, usage accounting, aggregate cost controls and an operator-controlled kill switch are not implemented. Keep Preview access limited and supervised, use synthetic non-sensitive content, and do not make the app publicly accessible until the operational safeguards are implemented and tested.

## Configuration

The project owns its Supabase client configuration. The workspace build resolves the opted-in `@creator-workspace/supabase-data` and `@creator-workspace/learning-assistant` client packages locally. Their package names and versions are declared by their capability manifests and project dependencies for independent project builds. Preview and Production use the same public variable names (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `TURNSTILE_SITE_KEY`) from their respective GitHub Actions environments. Never put service-role keys, CAPTCHA secrets, passwords or tokens in Git, Vite variables or chat.

## Data and access

- Records use `app_records` with `app_id=idea-garden`.
- RLS checks the current Auth user ID, app ID and membership for every operation.
- Self-enrollment is limited to anonymous identities and apps explicitly enabled for demo access.
- The app registry enables demo access for Idea Garden only.
- Each visitor sees only their own records; this is not a shared collaboration board.

## Session-driven browser verification

Read `BROWSER_VERIFICATION.md` for the project-level verification contract. Live CAPTCHA-protected sign-in is not automated in the suite; that requires a dedicated test Auth/CAPTCHA environment rather than a CAPTCHA bypass in public Preview.

## Repeatable tests and release

- `tests/e2e/idea-garden-isolation.spec.ts` uses two independent Playwright contexts and mocked Supabase requests to verify user-isolated UI behaviour.
- Database isolation is covered separately by synthetic two-user SQL RLS tests.
- Release request `releases/requests/idea-garden-v0.2.0.json` records the current Learning Assistant integration. The historical `0.1.0` and `0.1.1` releases remain in the append-only changelog; the `0.1.1` release request records the `supabase-data@1.1.0` dependency alignment. Public portfolio selection requires a separate reviewed publish request; Idea Garden remains unpublished.
