# Idea Garden

A package-based reference application demonstrating shared identity, the Turnstile access gate, and the provider-neutral data capability backed by Supabase.

## Data model

Idea Garden owns the `idea_garden` schema and its SQL migrations under `database/migrations`. The reference flow exercises four related tables:

- `collections` — user-owned groups of ideas.
- `ideas` — user-owned entries belonging to a collection.
- `tags` — user-owned reusable labels.
- `idea_tags` — a many-to-many relation connecting ideas and tags.

Composite foreign keys include `user_id`, preventing a row belonging to one user from being linked to another user's collection, idea, or tag. The schema enables RLS and defines owner policies. The Worker uses a server-only service-role credential because consumer apps receive a trusted user profile, not a Supabase JWT. Service-role requests bypass RLS; therefore the provider always applies a mandatory `user_id` filter and injects the authenticated user ID on inserts. Never expose the service-role key to browser code. This is an explicit server-side authorization boundary, not a claim that RLS applies to service-role calls.

The schema must be added to the Supabase project's **Exposed schemas** in API settings before the Data API can address it.

## Explicit migrations

Migrations are never run by build, deploy, preview deployment, or application startup. Run them as a deliberate operator action from the repository root:

```sh
DATA_DEVELOPMENT_DATABASE_URL='postgresql://…' \
  npm run platform --prefix packages/platform -- migrate \
  --app packages/apps/idea-garden --environment development
```

For Production, use `DATA_PRODUCTION_DATABASE_URL` and explicitly select `--environment production`. Use a dedicated database/migration connection string with schema ownership privileges; do not use the service-role API key as a database password. The migration runner serializes concurrent runs with a PostgreSQL advisory lock, applies each migration transactionally, records SHA-256 checksums, rejects changed applied migrations, and skips already-applied migrations. Never edit a migration after it has been applied; add a new migration instead.

Guest identities can save data as well as registered accounts. Guest-to-account conversion retains the same Auth user ID, so existing rows remain owned by the upgraded account.\n\n## Runtime data access

The Worker obtains the user profile from the Identity Hub on each data request. It passes that trusted user ID to the data capability. The capability only exposes tables declared in the app manifest. The Supabase provider scopes every read, update and delete by `user_id`, and overwrites `user_id` on insert. The browser calls same-origin application endpoints and never receives database credentials.

## Identity

Idea Garden uses the shared Identity Hub and does not create an identity-provider client. The Hub owns provider sessions; its consumer endpoint returns minimal identity metadata. Identity metadata is not an authorization token, so the Worker performs user-scoped data operations server-side.

## Build independently

Run `npm install`, `npm test`, and `npm run build` from this directory. The build injects only the public Identity Hub URL.

## AI-assisted idea development

Idea Garden opts into `@creator-workspace/capability-ai`, backed by the native Cloudflare Workers AI provider. Registered accounts can explicitly discover six fresh topics, choose one to generate and save a collection with five starter ideas, improve an idea description, explore directions for an idea, and summarize a collection. Users can rename or delete their own collections; deleting a collection permanently cascades to its ideas and idea-tag links after an explicit confirmation. AI routes require a verified non-anonymous Identity Hub account on the server; guest identities are denied even if they call the API directly. The existing manual collection and idea entry forms remain available to guest identities. A selected topic creates user-owned rows only after the user chooses **Build this garden**.

The interface is organized as a focused workspace: collections live in the navigation rail, idea capture is always prominent, and the garden supports full-text search, collection filtering and sorting. Ideas can be edited in an accessible dialog, including both title and notes. AI assistance is grouped into a compact studio and remains available only to registered accounts. The layout adapts to narrow screens, while the navigation rail collapses to a compact header.

AI is enabled in Development Preview only. Production remains disabled. The current demo has bounded requests but no per-user rate limiting or usage accounting; do not enable it broadly until cost controls are implemented. See [docs/AI.md](../../../docs/AI.md).
