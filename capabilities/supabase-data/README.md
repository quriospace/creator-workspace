# Supabase Data capability

Optional browser-side Supabase authentication and app-scoped record helpers. Projects opt in through the version-pinned capability declaration in their `project.json` and declare the matching package dependency.

Authentication modes are disabled by default. Pass the project manifest switches into `createWorkspaceDataCapability` (for example, `login: project.features.login === true` and `anonymousLogin: project.features.anonymous_login === true`). Email/password and OAuth login methods require `login`; anonymous sign-in additionally requires a fresh Turnstile CAPTCHA token and `anonymous_login`.

The package source is staged from the selected capability release before the project build. It can also be published as a standalone package when a project is extracted from this workspace.
