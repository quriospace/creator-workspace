import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = p => readFileSync(path.join(root, p), "utf8");
const preview = read(".github/workflows/deploy-app-preview.yml");
const production = read(".github/workflows/deploy-production.yml");
const platformCli = read("packages/platform/bin/platform.mjs");
const providerLoader = read("packages/platform/src/deployment.mjs");
const packageValidation = read(".github/workflows/validate-package-platform.yml");

test("package Preview requires exact PR and package validation", () => {
  assert.match(preview, /latestCheck\("PR validation"\)/);
  assert.match(preview, /latestCheck\("package-contracts"\)/);
  assert.match(preview, /Validated PR base SHA/);
  assert.match(preview, /pr\.head\.sha !== process\.env\.HEAD_SHA/);
  assert.ok(preview.includes("ref: ${{ needs.authorize.outputs.base_sha }}"));
  assert.ok(preview.includes("path: source"));
  assert.match(preview, /actions\/upload-artifact@v4/);
  assert.match(preview, /actions\/download-artifact@v4/);
  assert.match(preview, /deploy-artifact/);
  assert.doesNotMatch(preview, /platform\.mjs deploy --app/);
  assert.match(preview, /--ignore-scripts/);
  assert.ok(preview.indexOf("Final PR freshness check and deploy tested Preview artifact") > preview.indexOf("Download the tested application artifact"));
  assert.match(preview, /api\/ideas\/tags/);
  assert.match(preview, /cf-turnstile/);
  assert.match(preview, /sourceCommit/);
  assert.match(preview, /api\/ideas\/tags/);
  assert.match(preview, /cf-turnstile/);
  assert.match(preview, /sourceCommit/);
  assert.ok(preview.indexOf("Download the tested application artifact") > preview.indexOf("Validate the PR app against trusted Preview deployment policy"));
  assert.match(providerLoader, /deployApplicationArtifact/);
});

test("package Preview deploys only through trusted deployment tooling", () => {
  assert.ok(preview.includes("scripts/validate-app-preview.mjs"));
  assert.match(preview, /"--provider-root", "packages\/providers\/cloudflare-deployment"/);
  assert.match(providerLoader, /providerRoot: trustedProviderRoot/);
  assert.match(preview, /group: cloudflare-app-preview/);
  assert.match(preview, /cancel-in-progress: false/);
  assert.match(preview, /environment: Development/);
});

test("platform CLI requires an explicit deployment environment", () => {
  assert.match(platformCli, /deploymentCommand && !\["preview", "production"\]\.includes\(environment\)/);
  assert.match(platformCli, /deploymentEnvironment: environment/);
  assert.match(platformCli, /providerRoot: providerRoot/);
  assert.match(platformCli, /skipDependencyInstall: Boolean\(providerRoot\)/);
});

test("package Preview uses dedicated Workers and Development resources", () => {
  assert.match(preview, /"--environment", "preview"/);
  assert.match(preview, /cw_identity_preview/);
  assert.match(read("packages/apps/identity-hub/package.json"), /wrangler\.preview\.jsonc/);
  assert.match(read("packages/apps/idea-garden/package.json"), /wrangler\.preview\.jsonc/);
  assert.match(read("packages/apps/identity-hub/wrangler.preview.jsonc"), /identity-hub-preview/);
  assert.match(read("packages/apps/idea-garden/wrangler.preview.jsonc"), /identity-hub-preview/);
});

test("Production requires confirmation, exact Main validation and freshness", () => {
  assert.match(production, /confirm_production/);
  assert.match(production, /Main validation/);
  assert.match(production, /assertProductionDispatch/);
  assert.match(production, /requireLatestSuccessfulCheck/);
  assert.match(production, /"--environment", "production"/);
  assert.match(production, /"--provider-root", "packages\/providers\/cloudflare-deployment"/);
  assert.match(production, /environment: Production/);
  assert.match(production, /repos\.getBranch/);
  assert.match(production, /actions\/upload-artifact@v4/);
  assert.match(production, /actions\/download-artifact@v4/);
  assert.match(production, /deploy-artifact/);
  assert.ok(production.indexOf("Final Main freshness check and deploy tested Production artifact") > production.indexOf("Download the tested Production artifact"));
  assert.match(production, /api\/ideas\/tags/);
  assert.match(production, /cf-turnstile/);
  assert.match(production, /sourceCommit/);
});

test("Production keeps AI disabled and uses Production resources", () => {
  assert.match(production, /AI_ENABLED: 'false'/);
  assert.match(production, /PRODUCTION_SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(production, /PRODUCTION_TURNSTILE_SECRET_KEY/);
});

test("Identity Hub uses a separate cookie name for Preview", () => {
  assert.match(read("packages/apps/identity-hub/worker/index.mjs"), /IDENTITY_COOKIE_NAME/);
  assert.match(preview, /IDENTITY_COOKIE_NAME: cw_identity_preview/);
  assert.match(production, /IDENTITY_COOKIE_NAME: cw_identity/);
});

test("package CI actionlints the new deployment and validation workflows", () => {
  assert.match(packageValidation, /actionlint/);
  assert.match(packageValidation, /deploy-app-preview\.yml/);
  assert.match(packageValidation, /deploy-production\.yml/);
});
