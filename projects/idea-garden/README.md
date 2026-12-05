# Idea Garden

A private idea board demonstrating per-visitor anonymous demo identity, Supabase persistence, row-level security and Cloudflare preview hosting.

## Build independently

From this directory, run `npm install`, `npm run typecheck`, and `npm run build`. The build emits a self-contained `dist/` artifact containing the browser UI, `project.json`, and the compiled project API module `server.js`. The workspace assembler consumes this artifact; it does not compile or import this project's source.

The project owns its build command, dependencies, UI, API routes, tests and data adapter. It can be moved to another repository without changing its source imports or build architecture. Workspace-only deployment configuration is supplied by the assembler.

## Try the preview

Each browser receives its own temporary Supabase identity through CAPTCHA-protected anonymous sign-in. Ideas are private to that identity and persist in that browser's session. There is no shared username or password.

Use invented ideas only. Anonymous identities cannot be recovered after browser data is cleared or the session is lost. Supabase does not automatically clean up anonymous users, so review cleanup and abuse controls before a public launch.

## Configuration

The project owns its Supabase client configuration. The workspace build resolves the opted-in `@creator-workspace/supabase-data` capability package locally; the package name/version remains stable for independent project builds. Preview uses Development public variables and synthetic profile data. Production uses the separate `PRODUCTION_VITE_*` variables. Never put service-role keys, CAPTCHA secrets, passwords or tokens in Git, Vite variables or chat.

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
- Release request `releases/requests/idea-garden-v0.1.0.json` requests an immutable version tag only. Public portfolio selection requires a separate reviewed publish request.
