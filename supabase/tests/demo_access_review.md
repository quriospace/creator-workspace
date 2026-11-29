# Demo access verification checklist

Run only against the development project with invented test identities.

1. Confirm `workspace_apps.demo_enabled` is true only for `idea-garden`.
2. Create two distinct anonymous users through the app in separate browser contexts.
3. Confirm each identity can create, read, edit and delete its own ideas.
4. Confirm user A cannot read, update or delete user B's records, even when user A knows a record UUID.
5. Confirm an anonymous identity cannot insert a membership for any app where `demo_enabled=false`.
6. Confirm a non-anonymous authenticated user cannot use the demo self-enrollment policy.
7. Confirm unauthenticated `anon` cannot read or write app data.
8. Run the pgTAP schema test and event-trigger smoke test.
9. Re-run Supabase security and performance advisors and record remaining findings.

A successful UI flow is not proof of isolation; cross-user and cross-app checks must be verified.
