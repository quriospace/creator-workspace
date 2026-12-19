import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const appPreview=read(".github/workflows/deploy-app-preview.yml");
const appProduction=read(".github/workflows/deploy-app-production.yml");
const preview=read(".github/workflows/deploy-preview.yml");
const production=read(".github/workflows/deploy-production.yml");
const cleanup=read(".github/workflows/cleanup-preview.yml");
const migration=read(".github/workflows/migrate-app.yml");

test("deployment configuration uses identical unprefixed names in selected environments",()=>{
 for(const workflow of [appPreview,appProduction,preview,production,cleanup,migration]) assert.doesNotMatch(workflow,/(?:DEVELOPMENT|PRODUCTION)_(?:VITE_|TURNSTILE_|SUPABASE_|IDENTITY_|MCP_|OAUTH_)/);
 assert.match(appPreview,/environment: Development/);assert.match(preview,/environment: Development/);assert.match(cleanup,/environment: Development/);
 assert.match(appProduction,/environment: Production/);assert.equal((production.match(/environment: Production/g)||[]).length,1);
 assert.match(migration,/environment: \$\{\{ inputs\.profile == 'preview' && 'Development' \|\| 'Production' \}\}/);
});
test("Preview build maps only public Development values",()=>{
 const build=appPreview.slice(appPreview.indexOf("  build:"),appPreview.indexOf("  deploy:"));
 assert.match(build,/vars\.SUPABASE_URL/);assert.match(build,/vars\.SUPABASE_PUBLISHABLE_KEY/);assert.match(build,/vars\.TURNSTILE_SITE_KEY/);
 assert.doesNotMatch(build,/secrets\./);
});
test("Preview deploys the exact PR merge revision with Development-only secrets",()=>{
 assert.match(appPreview,/ref: \$\{\{ needs\.authorize\.outputs\.merge_sha \}\}/);
 assert.match(appPreview,/node packages\/platform\/cli\/bin\/cw\.mjs deploy --app/);
 assert.match(appPreview,/secrets\.CLOUDFLARE_API_TOKEN/);assert.match(appPreview,/secrets\.SUPABASE_SERVICE_ROLE_KEY/);
 assert.match(appPreview,/app_id == 'idea-garden' && secrets\.SUPABASE_SERVICE_ROLE_KEY/);
 assert.doesNotMatch(appPreview,/deploy-app-preview\.mjs|SOURCE_APP_PATH|trusted base-revision tooling/);
 assert.match(appPreview,/EXPECTED_HEAD/);assert.match(appPreview,/EXPECTED_MERGE/);
});
test("Production app build and deploy share one protected job with step-scoped credentials and a freshness recheck",()=>{
 assert.equal((appProduction.match(/environment: Production/g)||[]).length,1);
 const build=appProduction.slice(appProduction.indexOf("Build selected application"),appProduction.indexOf("Recheck main revision"));
 assert.doesNotMatch(build,/secrets\./);
 assert.ok(appProduction.indexOf("Recheck main revision and package validation immediately before Production deployment")<appProduction.indexOf("Deploy selected Production application"));
 assert.match(appProduction,/app_id == 'identity-hub' && secrets\.IDENTITY_COOKIE_SECRET/);
});
test("Production Worker secrets are step-scoped and smoke URL comes from Production environment",()=>{
 const deployJob=production.slice(production.indexOf("  deploy:"),production.indexOf("  smoke:"));
 const jobEnv=deployJob.slice(0,deployJob.indexOf("    steps:"));
 assert.doesNotMatch(jobEnv,/secrets\./);
 assert.match(deployJob,/secrets\.TURNSTILE_SECRET_KEY/);
 assert.match(deployJob,/vars\.WORKER_PRODUCTION_URL/);
 assert.match(production,/needs\.deploy\.outputs\.worker_url/);
 assert.ok(production.indexOf("Final freshness check before Production secret changes")<production.indexOf("Install required Production Turnstile Worker secrets"));
});
