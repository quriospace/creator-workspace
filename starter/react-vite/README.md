# React + TypeScript + Vite starter

New interactive projects start here. Static projects may continue using plain HTML/CSS/JavaScript.

## Browser verification
New projects created with `scripts/create-project.mjs` also receive `BROWSER_VERIFICATION.md` from the project template. Sessions should read it and use the browser to inspect and exercise real UI behaviour during implementation. Playwright MCP is preferred when connected; the Playwright CLI or another available browser tool is a fallback. Do not assume the sample MCP configuration means browser access is connected, and do not write a permanent UI test for every change.

## Supabase helpers included
- `src/lib/supabase.ts` creates the shared workspace client when the public URL and publishable key are configured.
- `src/lib/workspace-data.ts` provides session-derived user identity, anonymous demo sign-in, demo membership and app-scoped CRUD helpers.
- Project initialization copies both helper files into every new React/Vite project. The Supabase SDK is included in the starter dependencies, so a session can use the helpers without first enabling a capability.
- The default starter UI does not import the helpers. Projects that do not need auth or persistence can leave them unused and omit all Supabase environment variables.
- Set `VITE_SUPABASE_APP_ID` to the stable project ID when the app uses Supabase.
- Public anonymous sign-in requires CAPTCHA. Pass a Turnstile token to `startAnonymousDemo`; configure the Turnstile secret only in Supabase Auth settings.
- Never put service-role/secret keys or database passwords in browser variables.

Helpers are copy-forward snapshots. Update the starter first, then copy reviewed changes into existing projects. See `governance/PLATFORM_CONTRACT.md`, `governance/BACKEND_STANDARD.md` and `governance/PLAYWRIGHT.md`.

## Optional Kit AI helper
- `src/lib/kit-ai.ts` calls the workspace same-origin `/api/ai` endpoint.
- Use `kitAI.generate()` for supported educational tasks and `kitAI.status()` to check availability without running inference.
- Handle `KitAIError`, loading and unavailable states. Do not call a model provider directly or add provider keys to Vite variables.
- AI is optional; projects that do not use it can leave the helper unused.
- Read `governance/AI_STANDARD.md` for safety, privacy, rate limits and the zero-additional-cost conditions.
