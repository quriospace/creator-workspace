import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const preview = read(".github/workflows/deploy-app-preview.yml");
const production = read(".github/workflows/deploy-app-production.yml");

test("package application deployments select their dedicated GitHub environments", () => {
  assert.equal((preview.match(/environment: Development/g) || []).length, 2);
  assert.equal((production.match(/environment: Production/g) || []).length, 1);
  for (const workflow of [preview, production]) {
    assert.doesNotMatch(workflow, /(?:DEVELOPMENT|PRODUCTION)_(?:VITE_|TURNSTILE_|SUPABASE_|IDENTITY_)/);
  }
});

test("Preview build receives only public Development environment values", () => {
  const build = preview.slice(preview.indexOf("  build:"), preview.indexOf("  deploy:"));
  assert.match(build, /vars\.SUPABASE_URL/);
  assert.match(build, /vars\.SUPABASE_PUBLISHABLE_KEY/);
  assert.match(build, /vars\.TURNSTILE_SITE_KEY/);
  assert.doesNotMatch(build, /secrets\./);
});

test("Preview deploys the exact PR merge revision with Development-only credentials", () => {
  assert.match(preview, /ref: \$\{\{ needs\.authorize\.outputs\.merge_sha \}\}/);
  assert.match(preview, /node packages\/platform\/cli\/bin\/cw\.mjs deploy --app/);
  for (const secret of ["CLOUDFLARE_API_TOKEN", "IDENTITY_COOKIE_SECRET", "TURNSTILE_SECRET_KEY", "TURNSTILE_SESSION_SECRET", "SUPABASE_SERVICE_ROLE_KEY"]) {
    assert.match(preview, new RegExp("secrets\\." + secret));
  }
  assert.match(preview, /EXPECTED_HEAD/);
  assert.match(preview, /EXPECTED_MERGE/);
  assert.doesNotMatch(preview, /secrets\.PRODUCTION_/);
});

test("Production package build and deploy share one protected job with step-scoped secrets", () => {
  const deployStart = production.indexOf("      - name: Deploy selected Production application");
  const build = production.slice(production.indexOf("      - name: Build selected application"), production.indexOf("      - name: Recheck main revision"));
  const deploy = production.slice(deployStart);
  assert.doesNotMatch(build, /secrets\./);
  assert.match(deploy, /secrets\.CLOUDFLARE_API_TOKEN/);
  assert.match(deploy, /secrets\.SUPABASE_SERVICE_ROLE_KEY/);
  assert.ok(production.indexOf("Recheck main revision and package validation immediately before Production deployment") < deployStart);
  assert.match(production, /node packages\/platform\/cli\/bin\/cw\.mjs test:live/);
});
