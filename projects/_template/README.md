# {{PROJECT_TITLE}}

{{PROJECT_SUMMARY}}

## Browser verification
Read `BROWSER_VERIFICATION.md` before implementing or changing browser-visible behaviour. It explains how the coding session should inspect the running app, exercise requested changes, debug issues and iterate. This is interactive verification, not a requirement to add a permanent UI test for every change.

## Preview
When the branch is ready for review, use the authorized PR `/preview` comment workflow described in `governance/SESSION_PLAYBOOK.md`. The Preview contains all projects present in the selected branch and is served at `/projects/{{PROJECT_ID}}/`. Use synthetic data only.

## Runtime files
- `src/`: React and TypeScript application code, including optional shared Kit AI and Supabase helpers.
- `index.html`, `vite.config.ts`, `tsconfig.json`: Vite application setup.
- `assets/`: static project-owned assets copied into the build.
- `project.json`: structured metadata.
- `BROWSER_VERIFICATION.md`: project-level browser verification guidance for future sessions.
- `PROGRESS.md`: resume point for the next session.
- `CHANGELOG.md`: meaningful completed changes.

## Backend
Copy `.env.example` to `.env.local` for local development. The build scripts inject this project's stable app ID from `project.json`. Configure Supabase URL and publishable key in the GitHub Development/Production environment as appropriate. These are public browser settings; RLS must protect every exposed table. Never put service-role keys, passwords or private tokens in Vite variables, source code or Git.
