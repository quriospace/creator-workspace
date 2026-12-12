# Idea Garden

A private idea board demonstrating independently versioned capabilities: per-visitor anonymous demo identity, Supabase persistence, row-level security and conversational educational AI.

## Build independently

From this directory, run `npm install`, `npm run typecheck`, and `npm run build`. The build emits a self-contained `dist/` artifact containing the browser UI, `project.json`, and the compiled project API module `server.js`. The workspace assembler consumes this artifact; it does not compile or import this project's source.

The project owns its build command, dependencies, UI, API routes, tests and data adapter. It can be moved to another repository without changing its source imports or build architecture. Workspace-only deployment configuration is supplied by the assembler.

## Try the preview

Each browser receives its own temporary Supabase identity through CAPTCHA-protected anonymous sign-in. Ideas are private to that identity and persist in that browser's session. There is no shared username or password.

Use invented ideas only. Anonymous identities cannot be recovered after browser data is cleared or the session is lost. Supabase does not automatically clean up anonymous users, so review cleanup and abuse controls before a public launch.

## AI capability demo

Version 0.2.0 adds the independently versioned `ai` capability. The full-width AI chat uses the shared `@creator-workspace/ai` client and demonstrates multi-turn follow-up questions. The browser retains the visible thread only for the current session and sends a bounded recent transcript as context; the capability does not persist conversations and older turns may fall outside the 4,000-character context window. The trusted PR Preview enables the Workers AI binding and reports the capability as available; the deployed smoke test checks status only and does not invoke inference. The Preview generation endpoint is public and has no authentication or request rate limiting, so use it only for supervised demonstrations with synthetic, non-sensitive content. Production remains disabled. AI output can be incorrect and should be checked against trusted learning material.

## Configuration

The project owns its Supabase client configuration. The workspace build resolves the opted-in `@creator-workspace/supabase-data` capability package locally; the package name/version remains stable for independent project builds. Preview uses Development public variables. Production uses the separate `PRODUCTION_VITE_*` variables. Never put service-role keys, CAPTCHA secrets, passwords or tokens in Git, Vite variables or chat.

## Data and access

- Records use `app_records` with `app_id=idea-garden`.
- RLS checks the current Auth user ID, app ID and membership for every operation.
- Self-enrollment is limited to anonymous identities and apps explicitly enabled for demo access.
- The app registry enables demo access for Idea Garden only.
- Each visitor sees only their own records; this is not a shared collaboration board.

## Session-driven browser verification

Read `BROWSER_VERIFICATION.md` for the project-level verification contract. Use the connected Playwright MCP for interactive work when available. Live CAPTCHA-protected sign-in is not automated in the suite; that requires a dedicated test Auth/CAPTCHA environment rather than a CAPTCHA bypass in public Preview.

## Repeatable tests and release

- `tests/e2e/idea-garden-isolation.spec.ts` uses two independent Playwright contexts and mocked Supabase requests to verify user-isolated UI behavior.
- Database isolation is covered separately by synthetic two-user SQL RLS tests.
- Release request `releases/requests/idea-garden-v0.1.0.json` records the initial immutable version. Version 0.2.0 adds the AI capability and has a separate tag-only release request. Public portfolio selection requires a separate reviewed publish request; Idea Garden remains unpublished.
