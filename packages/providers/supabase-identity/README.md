# Supabase identity provider

Supabase Auth adapter for the identity integration library. The root export creates the provider-neutral browser auth adapter. The `./worker` export deliberately isolates server-side access-token verification so Worker consumers do not bundle the browser Supabase SDK.

Import from `@creator-workspace/provider-supabase-identity` or `@creator-workspace/provider-supabase-identity/worker`. Supabase client dependencies are owned by this provider package.
