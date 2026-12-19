import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const preview = read(".github/workflows/deploy-app-preview.yml");
const production = read(".github/workflows/deploy-app-production.yml");
const shared = read(".github/workflows/deploy-app.yml");

test("package application deployment entry points delegate to one reusable workflow", () => {
  assert.match(preview, /uses: \.\/\.github\/workflows\/deploy-app\.yml/);
  assert.match(production, /uses: \.\/\.github\/workflows\/deploy-app\.yml/);
  assert.match(preview, /profile: preview/);
  assert.ok(preview.includes("const match=command.match"));
  
  assert.match(production, /profile: production/);
  assert.match(preview, /expected_merge:/);
  assert.match(preview, /pull_request_number: \$\{\{ github\.event\.issue\.number \}\}/);
  assert.doesNotMatch(preview, /pull_request_number: \$\{\{ needs\.authorize\.outputs/);
  assert.match(production, /confirm_production:/);
  assert.doesNotMatch(preview, /node packages\/platform\/cli\/bin\/cw\.mjs deploy/);
  assert.doesNotMatch(production, /node packages\/platform\/cli\/bin\/cw\.mjs deploy/);
});

test("Preview builds the exact merge revision without deployment credentials", () => {
  assert.match(preview, /merge_sha/);
  const build = shared.slice(shared.indexOf("  preview-build:"), shared.indexOf("  preview-deploy:"));
  assert.match(build, /ref: \$\{\{ inputs\.source_ref \}\}/);
  assert.match(build, /vars\.SUPABASE_URL/);
  assert.match(build, /vars\.SUPABASE_PUBLISHABLE_KEY/);
  assert.match(build, /vars\.TURNSTILE_SITE_KEY/);
  assert.doesNotMatch(build, /secrets\./);
});

test("Preview deployment uses the exact PR merge code and rechecks authorization", () => {
  const deploy = shared.slice(shared.indexOf("  preview-deploy:"), shared.indexOf("  preview-live-test:"));
  assert.match(deploy, /ref: \\$\\{\\{ inputs\\.source_ref \\}\\}/);
  assert.doesNotMatch(deploy, /trusted_ref|source-tree/);
  assert.match(deploy, /node \\.github\\/scripts\\/deploy-app-preview\\.mjs/);
  assert.match(deploy, /EXPECTED_HEAD/);
  assert.match(deploy, /EXPECTED_BASE/);
  assert.match(deploy, /EXPECTED_MERGE/);
  for (const secret of ["CLOUDFLARE_API_TOKEN", "IDENTITY_COOKIE_SECRET", "TURNSTILE_SECRET_KEY", "TURNSTILE_SESSION_SECRET", "SUPABASE_SERVICE_ROLE_KEY"]) {
    assert.match(deploy, new RegExp("secrets\\\\." + secret));
  }
  const deployStep = deploy.indexOf("      - name: Deploy validated PR artifact using PR platform and provider code");
  assert.ok(deployStep > 0);
  assert.doesNotMatch(deploy.slice(0, deployStep), /secrets\\./);
  assert.match(deploy.slice(deployStep), /secrets\\.CLOUDFLARE_API_TOKEN/);
});

test("Production build and deploy remain in one protected job with step-scoped credentials", () => {
  const productionJob = shared.slice(shared.indexOf("  production:"));
  assert.match(productionJob, /environment: Production/);
  const build = productionJob.slice(productionJob.indexOf("      - name: Build selected application"), productionJob.indexOf("      - name: Recheck main revision"));
  const deploy = productionJob.slice(productionJob.indexOf("      - name: Deploy selected Production application"));
  assert.doesNotMatch(build, /secrets\./);
  assert.match(deploy, /secrets\.CLOUDFLARE_API_TOKEN/);
  assert.match(deploy, /secrets\.SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(productionJob, /main revision and package validation immediately before Production deployment/);
  assert.match(productionJob, /node packages\/platform\/cli\/bin\/cw\.mjs test:live/);
});

test("deployment entry points preserve dedicated environment and authorization boundaries", () => {
  assert.match(preview, /author_association/);
  assert.match(preview, /pr\.base\.ref!=="main"/);
  assert.match(preview, /pr\.head\.repo\?\.full_name!==repository/);
  assert.match(production, /github\.ref == 'refs\/heads\/main'/);
  assert.match(production, /inputs\.confirm_production/);
  assert.equal((shared.match(/environment: Development/g) || []).length, 2);
  assert.equal((shared.match(/environment: Production/g) || []).length, 1);
});
