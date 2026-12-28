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

## Build, deploy and migrations

Install the npm workspace dependency graph from the repository root, then run `cw test --app idea-garden`, `cw build --app idea-garden` or `cw workflow deploy --app idea-garden --profile preview`. Preview uses `wrangler.preview.jsonc` and the Development GitHub Environment; Production uses `wrangler.jsonc` and the protected Production GitHub Environment. Deployment consumes the inspected build artifact and does not execute the application build with deployment credentials.

Migrations are explicit operator actions and are never run by build, deploy, preview deployment or application startup. Use `cw workflow migrate plan --app idea-garden --profile preview`, `cw workflow migrate apply --app idea-garden --profile preview`, or the corresponding `production` profile command with the matching `DATA_DATABASE_URL`. The migration operation is handled by the dedicated Supabase migrations provider, separate from the runtime Supabase Data API provider. Plan is read-only; apply is serialized and checksum-protected. See [Platform operations](../../../docs/PLATFORM_OPERATIONS.md) and [Application-owned data](../../../docs/DATA.md).

Collection creation opens the new collection directly. Resource navigation returns the page to the top, and mutation feedback uses inline busy states and transient status toasts.


## Garden HTTP API

The browser uses one same-origin JSON contract:

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/garden` | Load the signed-in user's collections, ideas, tags and idea-tag links. |
| POST | `/api/garden/collections` | Create a collection. |
| PATCH / DELETE | `/api/garden/collections/:id` | Rename or delete an owned collection. |
| POST | `/api/garden/ideas` | Create an idea in an owned collection, optionally with up to eight tags. |
| PATCH / DELETE | `/api/garden/ideas/:id` | Update an idea's title, notes and tag links, or delete it. |

Every Garden route requires the shared Identity Hub session. The Worker derives the owner ID from that session; request bodies never select an owner. Guest identities may use Garden CRUD, while AI routes additionally require a registered account. The Turnstile gate protects the application API separately from identity authentication. If its short-lived access cookie expires during a mutation, the browser reopens the challenge and resumes the pending Garden mutation after verification. The Supabase browser SDK on the Identity Hub origin exclusively owns provider-session persistence and refresh-token rotation. When Supabase emits `TOKEN_REFRESHED`, the Hub republishes the current access token; the shared HttpOnly cookie contains only that encrypted access token, and the Hub Worker never refreshes provider sessions. The browser cookie may remain stored for up to 30 days, but the Hub rejects its contents as soon as the access token itself expires. Consumer apps check identity on page load and when the page regains focus; there is no timer-based session polling. If the shared access token expires before the SDK renews it, the browser returns through Identity Hub and resumes a pending mutation only when the same identity is restored; a different account cannot inherit the pending write.

Validation limits are consistent with the schema: collection names 1–80 characters, idea titles 1–120, notes up to 2,000, and up to eight tags of 1–32 characters. Duplicate collection names return HTTP 409; malformed input returns 400; missing or non-owned resources return 404; unsupported methods return 405; storage-provider failures return 503. API responses are not cached.

Tag edits use a difference update: only newly selected links are inserted and removed links are deleted, rather than deleting every existing link and recreating the entire set. All relation operations remain scoped to the authenticated owner. The Supabase data provider rejects unbounded deletes, malformed filter containers and attempts to update ownership or immutable row metadata.


## Interaction and visual consistency

Idea creation resolves the submitted element to an actual form before reading `FormData`; form listeners are bound once per rendered form. Collection rename and destructive confirmations remain open during their requests, expose busy labels, and close only after the mutation and refreshed data complete; success and failure are surfaced through the shared green/red toast. Collection and idea pages share the same resource heading structure, breadcrumb items align vertically without centering the trail, and AI actions use one loading treatment with result panels placed consistently outside their action panels.


## Idea detail actions

The Idea page keeps its edit form focused on editing and saving. The destructive Delete idea action is in the page header, separated visually from the edit card. The header and editor have breathing room, and applying an AI-improved note exposes a disabled Applying spinner state until the request completes.


### Starter-garden persistence

Starter-garden creation writes the collection and its five ideas as separate database operations. If a write fails, the Worker attempts best-effort compensating deletes for rows already created. This is not an atomic transaction: if cleanup also fails, partial data may remain. The API reports that possibility so users can refresh and inspect the garden before retrying. Strict all-or-nothing persistence would require a database transaction or RPC and is not currently part of this application contract.
