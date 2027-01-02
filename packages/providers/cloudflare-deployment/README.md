# Cloudflare deployment provider

Deployment provider implementing the platform deployment interface with Wrangler and Cloudflare
Workers. The provider owns Cloudflare-specific deployment behavior; platform deployment owns the
generic operation contract.

Import from `@creator-workspace/provider-cloudflare-deployment`. Its dependencies must be installed
before deployment operations execute.

## Dry runs

Use `cw deploy --profile preview --app idea-garden --dry-run` or
`cw workflow deploy --profile preview --app idea-garden --dry-run` to execute deployment
preflight and Wrangler's `deploy --dry-run` build checks. The provider validates the deployment
configuration and artifact but does not require deployment credentials or runtime binding values,
upload a Worker, write secrets, or activate routes. Workflow dry runs still run prepare tests and the application build, but skip live
verification because no deployment was published.

## Runtime secrets

The provider validates every declared runtime secret before invoking Wrangler, writes only those
values to a short-lived JSON file with owner-only permissions, and passes that file to the same
`wrangler deploy` command through `--secrets-file`. Wrangler uploads the Worker version and its
secrets together, so a deployment with runtime secrets still produces only one deployment entry.
The temporary file is removed after Wrangler exits, including when deployment fails.
