# {{PROJECT_TITLE}}

{{PROJECT_SUMMARY}}

## Preview
When the branch is ready for review, run **Actions → Deploy Cloudflare branch preview** manually. The Preview contains all projects present in the selected branch and is served at `/projects/{{PROJECT_ID}}/`. Use synthetic data only.

## Runtime files
- `src/`: React and TypeScript application code.
- `index.html`, `vite.config.ts`, `tsconfig.json`: Vite application setup.
- `assets/`: static project-owned assets copied into the build.
- `project.json`: structured metadata.
- `PROGRESS.md`: resume point for the next session.
- `CHANGELOG.md`: meaningful completed changes.

## Backend
Copy `.env.example` to `.env.local` for local development. The build scripts inject this project's stable app ID from `project.json`. Configure Supabase URL and publishable key in the GitHub Development/Production environment as appropriate. These are public browser settings; RLS must protect every exposed table. Never put service-role keys, passwords or private tokens in Vite variables, source code or Git.
