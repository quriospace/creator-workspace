# Supabase identity provider

Supabase Auth adapter for the identity integration library. The root export creates the provider-neutral browser auth adapter; the `./worker` export exposes the Worker-specific access-token verifier.

Import from `@creator-workspace/provider-supabase-identity` or `@creator-workspace/provider-supabase-identity/worker`. Supabase client dependencies are owned by this provider package.
