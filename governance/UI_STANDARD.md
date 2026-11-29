# UI framework standard

## Default stack

New interactive projects use:
- React 19 for UI components.
- TypeScript 5 for application code and contracts.
- Vite 7 for local development and static production builds.
- Cloudflare Workers Static Assets for hosting.
- Supabase JavaScript client for workspace authentication and data when a project needs a backend.

The starter lives in `starter/react-vite/`. The project-creation script uses it by default. Vite builds use relative asset paths so apps work below `/projects/<project-id>/`.

## Compatibility

Existing projects built with plain HTML, CSS and JavaScript remain supported. Do not rewrite a working legacy project only to satisfy the framework standard. New projects should use the React starter unless the creator explicitly asks for a small static page.

Keep shared, framework-independent utilities in `shared/`. Keep project-specific UI and state inside its project folder.

## Build contract

- Every React project has `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html` and `src/main.tsx`.
- Project build output is copied to `/projects/<project-id>/`.
- `project.json` is retained beside the compiled output for preview discovery.
- Supabase browser settings use `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. These are public configuration values, not privileged secrets.
- Never put a Supabase secret/service-role key in a Vite environment variable; all `VITE_*` values are bundled into browser-visible code.

## Framework changes

A framework or major-version change is a workspace maintenance task. Update the starter, build scripts, CI fixtures, Playwright coverage, and this standard together in one PR. Existing projects should continue building during the transition.
