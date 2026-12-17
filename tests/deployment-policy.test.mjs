import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const validation=read(".github/workflows/validate-workspace.yml"), preview=read(".github/workflows/deploy-preview.yml"), production=read(".github/workflows/deploy-production.yml"), cleanup=read(".github/workflows/cleanup-preview.yml"), release=read(".github/workflows/create-release-tags.yml"), agents=read("AGENTS.md"), playbook=read("governance/SESSION_PLAYBOOK.md");
test("validation serializes by exact PR or main target and cancels obsolete runs",()=>{
 assert.match(validation,/concurrency:\n  group: validate-\$\{\{/);
 assert.match(validation,/cancel-in-progress: true/);
 assert.match(validation,/name: "PR validation"/);
 assert.match(validation,/name: "Main validation"/);
});
test("release tags are a separate post-merge workflow gated by exact PR validation",()=>{
 assert.match(release,/name: Create release tags/);
 assert.match(release,/pull_request_target:/);
 assert.match(release,/workflow_dispatch:/);
 assert.match(release,/latestSuccessfulPrValidationCheck/);
 assert.match(release,/refs\/heads\/\" \+ defaultBranch/);
 assert.match(release,/contents: write/);
 assert.doesNotMatch(validation,/create-release-tags:/);
});
test("Preview builds and deploys exactly one selected project after exact validation",()=>{
 assert.ok(preview.includes("group: project-preview-${{ github.event.issue.number || github.event.pull_request.number }}"));
 assert.match(preview,/cancel-in-progress: false/);
 assert.ok(preview.includes("github.rest.repos.createDeployment"));
 assert.match(preview,/state: "success"/);
 assert.match(preview,/Use exactly \/preview <project-id>/);
 assert.match(preview,/needs: validation/);
 assert.match(preview,/needs\.validation\.outputs\.validated_head_sha/);
 assert.match(preview,/needs\.validation\.outputs\.validated_base_sha/);
 assert.match(preview,/npm run build:preview --prefix/);
 assert.match(preview,/_output\/deployment\/\$\{\{ steps\.request\.outputs\.project_id \}\}/);
 assert.match(preview,/platform:deploy:worker:preview/);
 assert.match(preview,/api\/projects\/\$PROJECT_ID\/health/);
 assert.match(preview,/browser_smoke:/);
 assert.match(preview,/portfolio-smoke\.spec\.ts/);
 const previewBuild=preview.slice(preview.indexOf("  build:"),preview.indexOf("\n  deploy:"));
 assert.doesNotMatch(previewBuild,/CLOUDFLARE_API_TOKEN/);
 assert.doesNotMatch(preview,/PRODUCTION_VITE_/);
 assert.doesNotMatch(preview,/^  cleanup:/m);
 assert.match(cleanup,/platform:delete:worker:preview/);
 assert.ok(cleanup.includes("github.rest.repos.listDeployments"));
 assert.match(cleanup,/isOwnedPreviewDeployment/);
 assert.match(cleanup,/cleanup_legacy_worker/);
});
test("Production selects one immutable portfolio project and requires exact Main validation",()=>{
 assert.match(production,/^on:\n  workflow_dispatch:/m);
 assert.match(production,/project_id:/);
 assert.match(production,/confirm_production:/);
 assert.match(production,/assertProductionDispatch/);
 assert.match(production,/checks\.listForRef/);
 assert.match(production,/Main validation/);
 assert.match(production,/npm run build:production --prefix/);
 assert.match(production,/_output\/deployment\/\$\{\{ steps\.select\.outputs\.project_id \}\}/);
 assert.match(production,/platform:deploy:worker:production/);
 assert.match(production,/final_freshness/);
 assert.ok(production.includes("github.sha"));
 assert.ok(production.includes("origin/main"));
 assert.doesNotMatch(production,/workflow_id: "validate-workspace\.yml"/);
});
test("project deployments use static per-project Wrangler configs, not a generator",()=>{
 for(const path of [".github/workflows/preview-projects.yml","scripts/project-worker-config.mjs","scripts/build-project-workers.mjs"])assert.equal(existsSync(new URL("../"+path,import.meta.url)),false,path+" must be retired");
 assert.equal(existsSync(new URL("../scripts/build-project-worker.mjs",import.meta.url)),true);
 for(const path of ["projects/home/wrangler.jsonc","projects/home/wrangler.preview.jsonc","projects/idea-garden/wrangler.jsonc","projects/idea-garden/wrangler.preview.jsonc","starter/react-vite/wrangler.jsonc","starter/react-vite/wrangler.preview.jsonc","starter/static-site/wrangler.jsonc","starter/static-site/wrangler.preview.jsonc"])assert.equal(existsSync(new URL("../"+path,import.meta.url)),true,path+" must exist");
});
test("repository instructions require one consolidated task commit",()=>{
 assert.match(agents,/One assigned task or review iteration produces one consolidated commit by default\./);
 assert.match(agents,/Do not use separate Contents API writes/);
 assert.match(playbook,/one consolidated commit/);
});
