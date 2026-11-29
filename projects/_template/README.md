# {{PROJECT_TITLE}}

{{PROJECT_SUMMARY}}

## Preview
Push this project on a `work/<id>/<task>` or `experiment/<id>/<task>` branch. Cloudflare Workers Builds creates or updates a branch preview. The project is served at `/projects/<id>/`.

## Runtime files
- `src/`: React and TypeScript application code.
- `index.html`, `vite.config.ts`, `tsconfig.json`: Vite application setup.
- `assets/`: static project-owned assets copied into the build.
- `project.json`: structured metadata.
- `PROGRESS.md`: resume point for the next session.
- `CHANGELOG.md`: meaningful completed changes.

## Backend
Copy `.env.example` to `.env.local` for local development. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from the workspace project. These are public browser settings; RLS must protect every exposed table. Never put service-role keys, passwords or private tokens in Vite variables, source code or Git.
