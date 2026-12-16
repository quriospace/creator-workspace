import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const validation = read(".github/workflows/validate-workspace.yml");
const preview = read(".github/workflows/deploy-preview.yml");
const production = read(".github/workflows/deploy-production.yml");
const agents = read("AGENTS.md");
const playbook = read("governance/SESSION_PLAYBOOK.md");

test("validation cancels obsolete runs within the same PR or branch", () => {
  assert.match(validation, /concurrency:\n  group: validate-\$\{\{ github\.event\.pull_request\.number \|\| github\.sha \}\}\n  cancel-in-progress: true/);
});

test("immutable release tags are created only after successful main validation", () => {
  assert.match(validation, /create-release-tags:\n    needs: \[scope, required\]/);
  assert.match(validation, /github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'/);
  assert.match(validation, /needs\.required\.result == 'success'/);
  assert.match(validation, /permissions:\n      contents: write/);
});

test("Preview requires an authorized project-specific comment and deploys one project", () => {
  assert.match(preview, /issue_comment:\n    types: \[created\]/);
  assert.match(preview, /pull_request_target:\n    types: \[closed\]/);
  assert.doesNotMatch(preview, /^  pull_request:\s*$/m);
  assert.match(preview, /Use exactly \/preview <project-id>/);
  assert.match(preview, /\["OWNER","MEMBER","COLLABORATOR"\]/);
  assert.match(preview, /github\.event\.issue\.state == 'open'/);
  assert.match(preview, /cancel-in-progress: true/);
  assert.match(preview, /PROJECT_ID/);
  assert.match(preview, /project-preview-\$\{\{ github\.run_id \}\}/);
  assert.match(preview, /_output\/deployment\/\$\{\{ steps\.request\.outputs\.project_id \}\}/);
  assert.match(preview, /npm run build:preview --prefix/);
  assert.match(preview, /node_modules\/\.bin\/platform:deploy:worker:preview/);
  assert.match(preview, /api\/projects\/\$PROJECT_ID\/health/);
  assert.match(preview, /node_modules\/\.bin\/platform:delete:worker:preview/);
  assert.doesNotMatch(preview, /PRODUCTION_VITE_/);
  const build = preview.slice(preview.indexOf("  build:"), preview.indexOf("\n  deploy:"));
  const deploy = preview.slice(preview.indexOf("  deploy:"), preview.indexOf("\n  smoke:"));
  assert.doesNotMatch(build, /CLOUDFLARE_API_TOKEN/);
  assert.ok(deploy.indexOf("Validate project-owned Wrangler configs against trusted deployment policy") < deploy.indexOf("Deploy the validated artifact"));
  assert.match(deploy, /Reject a stale or closed PR before using Preview credentials/);
});

test("Production dispatches only one portfolio-selected project from validated main", () => {
  assert.match(production, /^on:\n  workflow_dispatch:/m);
  assert.doesNotMatch(production, /^  (?:push|pull_request|workflow_run):/m);
  assert.match(production, /project_id:/);
  assert.match(production, /confirm_production:/);
  assert.match(production, /type: boolean\n        default: false/);
  assert.match(production, /REQUESTED_REF: \$\{\{ github\.ref \}\}/);
  assert.match(production, /CONFIRM_PRODUCTION: \$\{\{ inputs\.confirm_production \}\}/);
  assert.match(production, /workflow_id: "validate-workspace\.yml"/);
  assert.match(production, /head_sha: context\.sha/);
  assert.match(production, /environment: Production/);
  assert.match(production, /cancel-in-progress: false/);
  assert.match(production, /releases\/portfolio\.json/);
  assert.match(production, /npm run build:production --prefix/);
  assert.match(production, /node_modules\/\.bin\/platform:deploy:worker:production/);
  assert.match(production, /Recheck main immediately before Production deployment/);
  assert.ok(production.indexOf("Recheck main immediately before Production deployment") < production.indexOf("Deploy only the selected project Worker"));
  assert.doesNotMatch(production, /build:worker"/);
});

test("project deployments use static per-project Wrangler configs, not a generator", () => {
  for (const path of [
    ".github/workflows/preview-projects.yml",
    "scripts/project-worker-config.mjs",
    "scripts/build-project-workers.mjs"
  ]) assert.equal(existsSync(new URL("../" + path, import.meta.url)), false, path + " must be retired");
  assert.equal(existsSync(new URL("../scripts/build-project-worker.mjs", import.meta.url)), true);
  assert.equal(existsSync(new URL("../.github/workflows/deploy-preview.yml", import.meta.url)), true);
  assert.equal(existsSync(new URL("../.github/workflows/deploy-production.yml", import.meta.url)), true);
  for (const path of [
    "projects/home/wrangler.jsonc",
    "projects/home/wrangler.preview.jsonc",
    "projects/idea-garden/wrangler.jsonc",
    "projects/idea-garden/wrangler.preview.jsonc",
    "starter/react-vite/wrangler.jsonc",
    "starter/react-vite/wrangler.preview.jsonc",
    "starter/static-site/wrangler.jsonc",
    "starter/static-site/wrangler.preview.jsonc"
  ]) assert.equal(existsSync(new URL("../" + path, import.meta.url)), true, path + " must exist");
  assert.match(validation, /find scripts packages\/platform projects starter tests src -type f -name '\*\.mjs'/);
  assert.match(validation, /find \.github\/workflows -type f/);
});

test("repository instructions permanently require one consolidated task commit", () => {
  assert.match(agents, /One assigned task or review iteration produces one consolidated commit/);
  assert.match(agents, /Do not use separate Contents API writes/);
  assert.match(playbook, /one consolidated commit/);
});
