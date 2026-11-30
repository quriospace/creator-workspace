# UI framework standard

## Default stack
New interactive projects use React 19, TypeScript 5 and Vite 7. Cloudflare Workers Static Assets is the default host. The Supabase JS client and typed workspace-data helpers are included for projects that opt into authentication or data.

The starter lives in `starter/react-vite/`. Project builds use relative asset paths so apps work below `/projects/<project-id>/`.

## Compatibility and optional capabilities
- Existing plain HTML/CSS/JavaScript projects remain supported.
- Small static pages, games and visual experiments may remain framework-light.
- Supabase is optional. A project with no auth/data capability must build and run without Supabase environment variables.
- Playwright is the standard browser test runner for interactive projects. See `governance/PLAYWRIGHT.md`.
- Use the shared integration helpers before writing app-specific Supabase plumbing.

## Build contract
- Every React project has `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html` and `src/main.tsx`.
- Build output is copied to `/projects/<project-id>/`.
- Project metadata remains beside compiled output for preview discovery.
- Browser settings use `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and `VITE_SUPABASE_APP_ID`; these are public values.
- Never put service-role keys, secret keys or database passwords in Vite variables.

## Framework changes
A framework or major-version change is workspace maintenance. Update starter, build scripts, CI fixtures, Playwright coverage and this standard together in one PR. Existing projects must continue building.
