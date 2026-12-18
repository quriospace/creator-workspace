# Idea Garden

A package-based reference application demonstrating the shared runtime, Turnstile access gate, and centrally managed workspace identity.

## Identity

Idea Garden does not create an identity-provider client or store provider credentials. It uses the reusable identity client to query its same-origin Worker endpoint and redirect authentication actions to the Creator Workspace Identity Hub.

The Identity Hub owns the provider session and refresh-token persistence. It validates the access token and issues a short-lived HttpOnly cookie scoped to the shared application parent domain. Idea Garden's Worker forwards that cookie to the Hub through the `IDENTITY_HUB` Cloudflare Service Binding and returns only a minimal user profile. Apps never receive the refresh token.

The Worker request context uses `IDENTITY_HUB_HOST` to preserve the Hub hostname while using the Service Binding. This is a hostname setting, not a public URL fetch.

Anonymous visitors can continue as guests, create an email/password account, or log in. A guest can upgrade the existing identity with email/password without changing the user ID. Password recovery is handled centrally.

The shared cookie is identity context only, not authorization. Database ownership and access must later be enforced server-side with RLS.

## Build independently

Run `npm install`, `npm test`, and `npm run build` from this directory. The build injects only the public Identity Hub URL.
