# Idea Garden

A package-based reference application demonstrating the shared runtime, Turnstile access gate, and centrally managed Supabase identity.

## Identity

Idea Garden does not create its own Supabase client or store Supabase credentials. It uses the reusable identity package to query its same-origin Worker endpoint and redirect authentication actions to the Creator Workspace Identity Hub.

The Identity Hub owns Supabase Auth and the refresh-token session. It validates the Supabase access token and issues a short-lived HttpOnly cookie scoped to the shared application parent domain. Idea Garden's Worker forwards that cookie to the Hub and returns only a minimal user profile. Apps never receive the refresh token.

Anonymous visitors can continue as guests, create an email/password account, or log in. A guest can upgrade the existing identity with email/password without changing the Supabase user ID. Password recovery is handled centrally.

All participating apps must be hosted on HTTPS subdomains of the same cookie domain. The shared cookie is identity context only, not authorization. Database ownership and access must later be enforced server-side with RLS.

## Build independently

Run npm install, npm test, and npm run build from this directory. The build injects only the public Identity Hub URL.
