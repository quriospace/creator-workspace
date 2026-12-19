# Idea Garden

A package-based reference application demonstrating shared identity, the Turnstile access gate, provider-neutral data access and Cloudflare Workers AI.

## Workspace experience

Idea Garden uses resource-oriented navigation rather than a single dashboard:

- **Home** is the workspace overview. It lists collections, provides collection creation and offers AI topic discovery.
- **Collection** is a focused space for its ideas. It supports idea creation, collection rename/delete, AI idea generation and collection summaries.
- **Idea** is a dedicated editor with title, notes, delete, AI improvement and exploration. Its parent collection is shown in the breadcrumb and is not editable from the idea editor.

Navigation uses hash-based resource routes (for example, `#/collections/:id` and `#/ideas/:id`). This keeps deep links and browser history working without requiring a separate Worker fallback for each client-side route. The shared shell, labelled breadcrumbs, resource cards, forms, action rows and confirmation dialog use common patterns so additional resource types such as notebooks can be introduced without turning the sidebar into a list of every operation.

Collection and idea deletion require an explicit in-app confirmation. Idea edits update the title, notes and tags; the parent collection is intentionally fixed from the idea page. The browser never supplies a user ID; the Worker derives it from the Identity Hub session.

## Data model and security

Idea Garden owns the `idea_garden` schema and its SQL migrations under `database/migrations`. The reference flow exercises four related tables: `collections`, `ideas`, `tags`, and `idea_tags`.

Composite foreign keys include `user_id`, preventing a row belonging to one user from being linked to another user's collection, idea, or tag. The schema enables RLS and defines owner policies. The Worker uses a server-only service-role credential; service-role requests bypass RLS, so the provider always applies a mandatory `user_id` filter and injects the authenticated user ID on inserts. Never expose the service-role key to browser code.

Guest identities can save data as well as registered accounts. Guest-to-account conversion retains the same Auth user ID. AI endpoints require a verified non-anonymous Identity Hub account server-side. Prompts and model selection remain server-owned, and generated suggestions are not saved as AI history. AI is intended for isolated Development Preview only; Production remains disabled. Per-user rate limiting and usage accounting are not implemented, so do not enable AI broadly until cost controls exist. See [docs/AI.md](../../../docs/AI.md).

## Build independently

Run `npm install`, `npm test`, and `npm run build` from this directory. Migrations are explicit operator actions and are never run by build, deploy, preview deployment or application startup.

Collection creation opens the new collection directly. Resource navigation returns the page to the top, and mutation feedback uses inline busy states and transient status toasts.
