# Cloudflare deployment provider

Deployment provider implementing the platform deployment interface with Wrangler and Cloudflare
Workers. The provider owns Cloudflare-specific deployment behavior; platform deployment owns the
generic operation contract.

Import from `@creator-workspace/provider-cloudflare-deployment`. Its dependencies must be installed
before deployment operations execute.


## Dry runs

Use `cw deploy --dry-run` or `cw workflow deploy --dry-run` to execute deployment preflight and
Wrangler's `deploy --dry-run` build checks. The provider validates the deployment configuration and
required runtime values but does not upload a Worker, write secrets, or activate routes. Workflow
dry runs still run prepare tests and the application build, but skip live verification because no
deployment was published.

## Deployment entries when secrets are configured

A real deployment with runtime secrets intentionally invokes Wrangler deploy twice. First, it
uploads an unpublished Worker with `workers_dev`, routes and custom domains disabled. It then
installs the declared secrets and performs a second deploy using the public configuration.
Cloudflare therefore shows two deployment entries a few seconds apart. This sequencing ensures the
Worker is not publicly reachable before its required secrets are present.
