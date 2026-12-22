import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const preview = read(".github/workflows/deploy-app-preview.yml");
const production = read(".github/workflows/deploy-app-production.yml");
const shared = read(".github/workflows/run-deploy-app.yml");

test("package application deployment entry points delegate to one reusable workflow", () => {
  assert.match(preview, /uses: \.\/\.github\/workflows\/run-deploy-app\.yml/);
  assert.match(production, /uses: \.\/\.github\/workflows\/run-deploy-app\.yml/);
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

test("Preview reports success and failure back to the PR", () => {
  assert.ok(preview.includes("  report:"));
  assert.ok(preview.includes("      issues: write"));
  assert.ok(preview.includes("      pull-requests: write"));
  assert.ok(preview.includes("needs: [authorize, deploy]"));
  assert.ok(preview.includes("always()"));
  assert.ok(preview.includes("actions: read"));
  assert.ok(preview.includes("issues: write"));
  assert.ok(preview.includes("github.rest.issues.createComment"));
  assert.ok(preview.includes("github.rest.actions.listJobsForWorkflowRun"));
  assert.ok(shared.includes("preview_url:"));
  assert.ok(shared.includes("value: ${{ jobs.preview-deploy.outputs.url }}"));
});

test("Development and Production share the tenant cookie domain across applications", () => {
  const workflowDocs = read("governance/GITHUB_WORKFLOW.md");
  assert.ok(workflowDocs.includes("| `IDENTITY_COOKIE_DOMAIN` | `quriospace.workers.dev` | `quriospace.workers.dev` |"));
  assert.ok(!workflowDocs.includes("| `IDENTITY_COOKIE_DOMAIN` | `identity-hub-preview.quriospace.workers.dev`"));
});
test("Identity Hub receives the Turnstile site key required by its public build configuration", () => {
  const mapping = "APP_CONFIG_IDENTITY_TURNSTILE_SITE_KEY: ${{ steps.resolve.outputs.app_id == 'identity-hub' && vars.TURNSTILE_SITE_KEY || '' }}";
  assert.equal(shared.split(mapping).length - 1, 2);
  assert.equal(shared.includes("APP_CONFIG_IDENTITY_TURNSTILE_SITE_KEY: ${{ steps.resolve.outputs.app_id == 'idea-garden'"), false);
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

test("Preview deploys the exact PR merge revision with Development-only credentials and live-tests under the app lock", () => {
  const deploy = shared.slice(shared.indexOf("  preview-deploy:"), shared.indexOf("  production:"));
  assert.ok(deploy.includes("ref: ${{ inputs.source_ref }}"));
  assert.ok(deploy.includes("cloudflare-app-preview-${{ inputs.application }}"));
  assert.ok(deploy.includes("Deploy PR platform, provider and application code to isolated Development"));
  assert.ok(deploy.includes('node packages/platform/cli/bin/cw.mjs workflow deploy --stage deploy --app "$APP_PATH" --profile preview'));
  assert.ok(deploy.includes("Verify deployed PR revision while retaining the Preview lock"));
  assert.ok(deploy.includes('node packages/platform/cli/bin/cw.mjs workflow deploy --stage verify --app "$APP_PATH" --profile preview'));
  assert.ok(!deploy.includes("github.event.repository.default_branch"));
  assert.ok(!deploy.includes("TRUSTED_APP_PATH"));
  assert.ok(!deploy.includes("--trusted-app"));
  assert.ok(!shared.includes("  preview-live-test:"));
  assert.ok(deploy.includes('IDENTITY_COOKIE_NAME: "cw_identity_preview"'));
  const deployStep = deploy.indexOf("      - name: Deploy PR platform, provider and application code to isolated Development");
  assert.ok(deployStep > 0);
  assert.doesNotMatch(deploy.slice(0, deployStep), /secrets\./);
  for (const secret of ["CLOUDFLARE_API_TOKEN", "IDENTITY_COOKIE_SECRET", "TURNSTILE_SECRET_KEY", "TURNSTILE_SESSION_SECRET", "SUPABASE_SERVICE_ROLE_KEY"]) assert.ok(deploy.slice(deployStep).includes("secrets." + secret));
  assert.ok(deploy.indexOf("Verify deployed PR revision while retaining the Preview lock") > deployStep);
});
test("Production build and deploy remain in one protected job with step-scoped credentials", () => {
  const productionJob = shared.slice(shared.indexOf("  production:"));
  assert.match(productionJob, /environment: Production/);
  const build = productionJob.slice(productionJob.indexOf("      - name: Prepare Production application through the shared workflow"), productionJob.indexOf("      - name: Recheck main revision"));
  assert.match(build, /workflow deploy --stage prepare/);
  const deploy = productionJob.slice(productionJob.indexOf("      - name: Deploy selected Production application"));
  assert.doesNotMatch(build, /secrets\./);
  assert.match(deploy, /secrets\.CLOUDFLARE_API_TOKEN/);
  assert.match(deploy, /secrets\.SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(productionJob, /main revision and package validation immediately before Production deployment/);
  assert.match(productionJob, /Main validation/);
  assert.match(productionJob, /node packages\/platform\/cli\/bin\/cw\.mjs workflow deploy --stage verify/);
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
