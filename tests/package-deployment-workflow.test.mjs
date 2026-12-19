import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = p => readFileSync(path.join(root, p), "utf8");
const preview = read(".github/workflows/deploy-app-preview.yml");
const production = read(".github/workflows/deploy-production.yml");
test("package Preview requires exact PR and package validation", () => {
  assert.match(preview, /latestCheck\("PR validation"\)/);
  assert.match(preview, /latestCheck\("package-contracts"\)/);
  assert.match(preview, /Validated PR base SHA/);
  assert.match(preview, /pr\.head\.sha !== process\.env\.HEAD_SHA/);
});
test("package Preview is globally serialized and uses Development config", () => {
  assert.match(preview, /group: cloudflare-app-preview/);
  assert.match(preview, /cancel-in-progress: false/);
  assert.match(preview, /--environment preview/);
  assert.match(preview, /environment: Development/);
  assert.match(preview, /cw_identity_preview/);
  assert.match(read("packages/apps/identity-hub/package.json"), /wrangler\.preview\.jsonc/);
  assert.match(read("packages/apps/idea-garden/package.json"), /wrangler\.preview\.jsonc/);
});
test("Production requires confirmation, exact Main validation and freshness", () => {
  assert.match(production, /confirm_production/);
  assert.match(production, /Main validation/);
  assert.match(production, /REQUESTED_REF !== "refs\/heads\/main"/);
  assert.match(production, /--environment production/);
  assert.match(production, /environment: Production/);
  assert.match(production, /repos\.getBranch/);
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
