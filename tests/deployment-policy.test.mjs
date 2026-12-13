import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const validation = read(".github/workflows/validate-workspace.yml");
const preview = read(".github/workflows/preview-projects.yml");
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

test("Preview requires an explicit trusted /preview comment and supersedes stale requests", () => {
  assert.match(preview, /issue_comment:\n    types: \[created\]/);
  assert.match(preview, /pull_request_target:\n    types: \[closed\]/);
  assert.doesNotMatch(preview, /^  pull_request:\s*$/m);
  assert.match(preview, /github\.event\.comment\.body == '\/preview'/);
  assert.match(preview, /\["OWNER","MEMBER","COLLABORATOR"\]/);
  assert.match(preview, /cancel-in-progress: true/);
  assert.match(preview, /github\.event\.issue\.state == 'open'/);
  assert.match(preview, /contains\(fromJSON\('\["OWNER","MEMBER","COLLABORATOR"\]'\), github\.event\.comment\.author_association\)/);
  assert.match(preview, /github\.run_id/);
  assert.match(preview, /pr\.head\.sha !== process\.env\.EXPECTED_HEAD_SHA/);
});

test("Production has no automatic deployment trigger and requires explicit dispatch from validated main", () => {
  assert.match(production, /^on:\n  workflow_dispatch:/m);
  assert.doesNotMatch(production, /^  (?:push|pull_request|workflow_run):/m);
  assert.match(production, /confirm_production:\n        description:/);
  assert.match(production, /type: boolean\n        default: false/);
  assert.match(production, /REQUESTED_REF: \$\{\{ github\.ref \}\}/);
  assert.match(production, /CONFIRM_PRODUCTION: \$\{\{ inputs\.confirm_production \}\}/);
  assert.match(production, /workflow_id: "validate-workspace\.yml"/);
  assert.match(production, /head_sha: context\.sha/);
  assert.match(production, /environment: Production/);
  assert.match(production, /cancel-in-progress: false/);
  assert.match(production, /current_main=.*origin\/main/);
  assert.match(production, /Recheck main immediately before Production deployment/);
});

test("repository instructions permanently require one consolidated task commit", () => {
  assert.match(agents, /One assigned task or review iteration produces one consolidated commit/);
  assert.match(agents, /Do not use separate Contents API writes/);
  assert.match(playbook, /one consolidated commit/);
});


test("Production checks freshness before changing secrets and deploys only after a successful bulk update", () => {
  assert.match(production, /PRODUCTION_VITE_TURNSTILE_SITE_KEY/);
  assert.match(production, /PRODUCTION_TURNSTILE_SECRET_KEY/);
  assert.match(production, /PRODUCTION_TURNSTILE_SESSION_SECRET/);
  assert.match(production, /TURNSTILE_SESSION_SECRET.*-ge 32/);
  assert.match(production, /Final freshness check before Production secret changes/);
  assert.match(production, /id: pre_secrets_freshness/);
  assert.match(production, /Install required Production Turnstile Worker secrets in one bulk update/);
  assert.match(production, /wrangler" secret bulk "\$secrets_file"/);
  assert.doesNotMatch(production, /secret put TURNSTILE_/);
  assert.match(production, /id: deploy_freshness/);
  assert.ok(production.indexOf("Validate deployment configuration") < production.indexOf("Final freshness check before Production secret changes"));
  assert.ok(production.indexOf("Final freshness check before Production secret changes") < production.indexOf("Install required Production Turnstile Worker secrets in one bulk update"));
  assert.ok(production.indexOf("Install required Production Turnstile Worker secrets in one bulk update") < production.indexOf("Recheck main immediately before Production deployment"));
  assert.ok(production.indexOf("Recheck main immediately before Production deployment") < production.indexOf("Deploy production Worker"));
});
