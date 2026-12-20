# Legacy workspace UI framework standard

> Legacy workspace guidance: this describes project-level `project.json`, the shared workspace assembler and legacy starters. New package apps own their `package.json`, build contract and portable artifact; see `docs/PACKAGE_BASED_APPLICATIONS.md`.

New interactive projects use React 19, TypeScript 5 and Vite 7. Small/static pages may remain HTML/CSS/JS. The default starter has no optional backend SDK. Supabase is added only when a project opts into the versioned `supabase-data` package and supplies its own client adapter.

Every project owns its build command and dependencies. Its build emits a portable `dist/` artifact containing UI assets, `project.json` and an optional self-contained `server.js`. The workspace assembler combines built artifacts and serves UI at `/projects/<id>/`; it does not compile project source. Browser variables are public. Use Playwright for interactive session-time verification and selected regression tests; do not create a permanent UI test for every change.
