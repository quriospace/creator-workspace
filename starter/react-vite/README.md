# React + TypeScript + Vite starter

New interactive projects start here. Static projects may continue using plain HTML/CSS/JavaScript.

## Optional Supabase integration
- `src/lib/supabase.ts` creates the shared workspace client only when public URL and publishable key are configured.
- `src/lib/workspace-data.ts` provides session-derived user identity, anonymous demo sign-in, opt-in demo membership and app-scoped CRUD helpers.
- Set `VITE_SUPABASE_APP_ID` to the stable project ID.
- Supabase is optional; projects without auth/data should work without any Supabase environment variables.
- Public anonymous sign-in requires CAPTCHA. Pass a Turnstile token to `startAnonymousDemo`; configure the Turnstile secret only in Supabase Auth settings.
- Never put service-role/secret keys or database passwords in browser variables.

See `governance/PLATFORM_CONTRACT.md` and `governance/BACKEND_STANDARD.md`.
