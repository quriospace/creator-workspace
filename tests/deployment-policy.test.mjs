import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const validation = read(".github/workflows/validate-workspace.yml");
const preview = read(".github/workflows/deploy-preview.yml");
const production = read(".github/workflows/deploy-production.yml");
const lifecycle = read(".github/workflows/post-merge-automation.yml");
const agents = read("AGENTS.md");
const playbook = read("governance/SESSION_PLAYBOOK.md");

test("validation accepts manual dispatch and authorized exact /validate-workspace PR comments", () => {
  assert.ok(validation.startsWith("name: Validate workspace\non:\n  workflow_dispatch:"));
  assert.ok(!/^  (pull_request|push):/m.test(validation));
  assert.ok(validation.includes("pr_number:"));
  assert.ok(validation.includes("format('ignored-{0}', github.run_id)"));
  assert.ok(validation.includes("github.event.issue.state == 'open'"));
  assert.ok(validation.includes("issue_comment:"));
  assert.ok(validation.includes("github.event.issue.number"));
  assert.ok(validation.includes("issue.number) || ''"));
  assert.ok(validation.includes("github.event.comment.body == '/validate-workspace'"));
  assert.ok(validation.includes("/validate-workspace"));
  assert.ok(validation.includes('event.comment.body !== "/validate-workspace"'));
  assert.ok(validation.includes("event.comment.author_association"));
  assert.ok(validation.includes("steps.target.outputs.validation_sha"));
  assert.ok(validation.includes("Run this trusted workflow from main"));
  assert.ok(validation.includes("github.rest.checks.create"));
  assert.ok(validation.includes('name: "Main validation"'));
  assert.ok(validation.includes("head_sha: pr.head.sha"));
  assert.ok(validation.includes("github.rest.checks.update"));
  assert.ok(validation.includes("Complete the PR check"));
  assert.ok(validation.includes("PREFERRED_RUNNER"));
  assert.ok(!validation.includes("create-release-tags:"));
});

test("release tagging is automatic after merged PRs and verifies exact-head validation", () => {
  assert.ok(lifecycle.startsWith("name: Post-merge automation\non:\n  pull_request_target:\n    types: [closed]"));
  assert.ok(lifecycle.includes("create-release-tags:"));
  assert.ok(lifecycle.includes("github.event.pull_request.merged == true"));
  assert.ok(lifecycle.includes("checks.listForRef"));
  assert.ok(lifecycle.includes("ref: pr.head.sha"));
  assert.ok(lifecycle.includes('latest.conclusion !== "success"'));
  assert.ok(lifecycle.includes('merge-base "$PR_HEAD_SHA" "$MERGE_SHA^1"'));
  assert.ok(lifecycle.includes("scripts/create-release-tags.sh"));
  assert.ok(lifecycle.includes("contents: write"));
  assert.ok(lifecycle.includes("Check out trusted release automation from the default branch"));
});

test("Preview is an explicit trusted comment and requires the latest exact-head validation", () => {
  assert.ok(preview.startsWith("name: Deploy preview\non:\n  issue_comment:"));
  assert.ok(!preview.includes("pull_request_target:"));
  assert.ok(!/^  pull_request:\s*$/m.test(preview));
  assert.ok(preview.includes("github.event.comment.body == '/deploy-preview'"));
  assert.ok(preview.includes("A newer /deploy-preview request is required."));
  assert.ok(!preview.includes("A newer /preview request is required."));
  assert.ok(preview.includes('["OWNER","MEMBER","COLLABORATOR"]'));
  assert.ok(preview.includes("cancel-in-progress: false"));
  assert.ok(preview.includes("needs: validation"));
  assert.ok(preview.includes("checks.listForRef"));
  assert.ok(preview.includes('latest.conclusion !== "success"'));
  assert.ok(preview.includes("PREFERRED_RUNNER"));
  assert.ok(!preview.includes("cleanup-preview:"));
});

test("PR cleanup runs automatically on closure and is independent of validation", () => {
  assert.ok(lifecycle.includes("cleanup-preview:"));
  assert.ok(lifecycle.includes("github.event.action == 'closed'"));
  assert.ok(lifecycle.includes('wrangler" preview delete --name "pr-$PR_NUMBER"'));
  const cleanupSection = lifecycle.slice(lifecycle.indexOf("  cleanup-preview:"), lifecycle.indexOf("  create-release-tags:"));
  assert.ok(!cleanupSection.includes("needs:"));
  assert.ok(lifecycle.includes("PREFERRED_RUNNER"));
});

test("Production remains a separate explicit workflow and requires latest main validation", () => {
  assert.ok(production.startsWith("name: Deploy production\non:\n  workflow_dispatch:"));
  assert.ok(!production.includes("issue_comment:"));
  assert.ok(!production.includes("/deploy-production"));
  assert.ok(!/^  (push|pull_request|workflow_run):/m.test(production));
  assert.ok(production.includes("confirm_production:"));
  assert.ok(production.includes("type: boolean"));
  assert.ok(production.includes("REQUESTED_REF:"));
  assert.ok(production.includes("CONFIRM_PRODUCTION:"));
  assert.ok(production.includes('check.name === "Main validation"'));
  assert.ok(production.includes("ref: context.sha"));
  assert.ok(production.includes('latest.conclusion !== "success"'));
  assert.ok(production.includes("environment: Production"));
  assert.ok(production.includes("cancel-in-progress: false"));
  assert.ok(production.includes("origin/main"));
  assert.ok(production.includes("Recheck main immediately before Production deployment"));
  assert.ok(production.includes("PREFERRED_RUNNER"));
});

test("runner selection passes PREFERRED_RUNNER through and defaults to GitHub-hosted", () => {
  for (const workflow of [validation, preview, production, lifecycle]) {
    assert.ok(workflow.includes("vars.PREFERRED_RUNNER || 'ubuntu-latest'"));
    assert.ok(!workflow.includes("vars.PREFERRED_RUNNER =="));
  }
});

test("repository instructions require one consolidated task commit", () => {
  assert.ok(agents.includes("One assigned task or review iteration produces one consolidated commit"));
  assert.ok(agents.includes("Do not use separate Contents API writes"));
  assert.ok(playbook.includes("one consolidated commit"));
});

test("Production checks freshness before changing secrets and deploys only after a successful bulk update", () => {
  assert.ok(production.includes("PRODUCTION_VITE_SUPABASE_URL"));
  assert.ok(production.includes("PRODUCTION_TURNSTILE_SECRET_KEY"));
  assert.ok(production.includes("PRODUCTION_TURNSTILE_SESSION_SECRET"));
  assert.ok(production.includes("TURNSTILE_SESSION_SECRET"));
  assert.ok(production.includes("Final freshness check before Production secret changes"));
  assert.ok(production.includes("id: pre_secrets_freshness"));
  assert.ok(production.includes("Install required Production Turnstile Worker secrets in one bulk update"));
  assert.ok(production.includes('wrangler" secret bulk "$secrets_file"'));
  assert.ok(!production.includes("secret put TURNSTILE_"));
  assert.ok(production.includes("id: deploy_freshness"));
  assert.ok(production.indexOf("Validate deployment configuration") < production.indexOf("Final freshness check before Production secret changes"));
  assert.ok(production.indexOf("Final freshness check before Production secret changes") < production.indexOf("Install required Production Turnstile Worker secrets in one bulk update"));
  assert.ok(production.indexOf("Install required Production Turnstile Worker secrets in one bulk update") < production.indexOf("Recheck main immediately before Production deployment"));
  assert.ok(production.indexOf("Recheck main immediately before Production deployment") < production.indexOf("Deploy production Worker"));
});
