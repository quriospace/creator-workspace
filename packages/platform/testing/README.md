# Platform testing adapter

This package implements the mechanics for application-local and profile-specific live assertions. It is an executor adapter called by `@creator-workspace/platform-validation`, not an independent validation policy, selection or workflow layer.

- Local application tests execute the app's conventional `scripts.test`.
- Live assertions load the profile-specific entry point declared by `creatorWorkspaceApp.tests.live`, require an explicit preview/production profile, and require an HTTPS deployment URL.
- The validation package owns when these operations run, their check IDs/phases, and aggregate check reporting.

Applications own their test implementation and fixtures. The adapter does not install app/provider dependencies.
