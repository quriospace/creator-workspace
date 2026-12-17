import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import test from "node:test";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const validation = read(".github/workflows/validate-workspace.yml");
const preview = read(".github/workflows/deploy-preview.yml");
const production = read(".github/workflows/deploy-production.yml");
const cleanup = read(".github/workflows/cleanup-preview.yml");
const releaseTags = read(".github/workflows/create-release-tags.yml");

function extractFunction(source, name) {
  const marker = "function " + name + "(";
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, "workflow must define " + name);
  const open = source.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === "{") depth++;
    if (source[i] === "}") {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  assert.fail("unterminated workflow function " + name);
}

function workflowFunction(source, name) {
  return vm.runInNewContext("(" + extractFunction(source, name) + ")");
}

test("validation authorization accepts only exact commands from trusted members on open PRs", () => {
  const authorize = workflowFunction(validation, "isAuthorizedValidationComment");
  const base = {
    issue: { pull_request: {}, state: "open" },
    comment: { body: "/validate-workspace", author_association: "MEMBER" }
  };
  assert.equal(authorize(base), true);
  for (const association of ["OWNER", "MEMBER", "COLLABORATOR"]) {
    assert.equal(authorize({ ...base, comment: { ...base.comment, author_association: association } }), true);
  }
  for (const association of ["CONTRIBUTOR", "FIRST_TIME_CONTRIBUTOR", "NONE", undefined]) {
    assert.equal(authorize({ ...base, comment: { ...base.comment, author_association: association } }), false);
  }
  assert.equal(authorize({ ...base, comment: { ...base.comment, body: "/validate-workspace " } }), false);
  assert.equal(authorize({ ...base, issue: { ...base.issue, state: "closed" } }), false);
  assert.equal(authorize({ ...base, issue: { state: "open" } }), false);
  assert.equal(authorize({ comment: base.comment }), false);
});

test("Preview authorization rejects closed issues, untrusted authors and near-match commands", () => {
  const authorize = workflowFunction(preview, "isAuthorizedPreviewComment");
  const base = {
    issue: { pull_request: {}, state: "open" },
    comment: { body: "/deploy-preview idea-garden", author_association: "COLLABORATOR" }
  };
  assert.equal(authorize(base), true);
  assert.equal(authorize({ ...base, comment: { ...base.comment, author_association: "CONTRIBUTOR" } }), false);
  assert.equal(authorize({ ...base, comment: { ...base.comment, body: "/deploy-preview idea-garden " } }), false);
  assert.equal(authorize({ ...base, issue: { ...base.issue, state: "closed" } }), false);
  assert.equal(authorize({ ...base, issue: { state: "open" } }), false);
});
test("Preview eligibility is independently defined and rejects invalid PRs in both jobs", () => {
  const buildStart = preview.indexOf("\n  build:");
  const deployStart = preview.indexOf("\n  deploy:", buildStart);
  assert.notEqual(buildStart, -1, "Preview workflow must define a build job");
  assert.notEqual(deployStart, -1, "Preview workflow must define a deploy job");
  const buildJob = preview.slice(buildStart, deployStart);
  const repository = "owner/repo";
  const base = {
    state: "open",
    base: { ref: "main", repo: { full_name: repository } },
    head: { repo: { full_name: repository } }
  };

  // github-script steps execute independently; exercise the helper extracted
  // from each job's own script rather than relying on the other job's scope.
  for (const [job, source] of [["validation", preview], ["build", buildJob]]) {
    const eligible = workflowFunction(source, "isEligiblePreviewPullRequest");
    assert.equal(eligible(base, repository), true, job + " accepts an eligible PR");
    assert.equal(eligible({ ...base, head: { repo: { full_name: "contributor/repo" } } }, repository), false, job + " rejects fork heads");
    assert.equal(eligible({ ...base, base: { ...base.base, repo: { full_name: "other/repo" } } }, repository), false, job + " rejects foreign base repositories");
    assert.equal(eligible({ ...base, state: "closed" }, repository), false, job + " rejects closed PRs");
    assert.equal(eligible({ ...base, base: { ...base.base, ref: "release" } }, repository), false, job + " rejects non-main base branches");
    assert.equal(eligible({ ...base, head: { repo: null } }, repository), false, job + " rejects missing head repositories");
  }
});

test("Preview and Production require the newest GitHub Actions validation check to have succeeded", () => {
  const previewSelect = workflowFunction(preview, "requireLatestSuccessfulCheck");
  const productionSelect = workflowFunction(production, "requireLatestSuccessfulCheck");
  const check = (id, name, created_at, conclusion = "success", app = "github-actions") => ({
    id, name, created_at, status: "completed", conclusion, app: { slug: app }
  });
  const checks = [
    check(1, "PR validation", "2026-01-01T00:00:00Z", "success"),
    check(2, "PR validation", "2026-01-02T00:00:00Z", "success"),
    check(3, "PR validation", "2026-01-03T00:00:00Z", "failure"),
    check(4, "PR validation", "2026-01-04T00:00:00Z", "success", "third-party"),
    check(5, "Main validation", "2026-01-02T00:00:00Z", "success")
  ];
  for (const select of [previewSelect, productionSelect]) {
    assert.throws(() => select(checks, "PR validation"), /not successful/);
    assert.equal(select(checks, "Main validation").id, 5);
    assert.throws(() => select([], "Main validation"), /not successful/);
    assert.throws(() => select([check(6, "Main validation", "2026-01-05T00:00:00Z", "in_progress", "github-actions")], "Main validation"), /not successful/);
  }
  assert.equal(previewSelect([checks[0], checks[1]], "PR validation").id, 2);
});

test("Production dispatch requires main and an explicit true confirmation", () => {
  const authorize = workflowFunction(production, "assertProductionDispatch");
  assert.doesNotThrow(() => authorize("refs/heads/main", "true"));
  for (const ref of ["refs/heads/feature", "refs/tags/v1.0.0", "", undefined]) {
    assert.throws(() => authorize(ref, "true"), /only be dispatched from main/);
  }
  for (const confirmation of ["false", "TRUE", "", undefined]) {
    assert.throws(() => authorize("refs/heads/main", confirmation), /confirm_production to true/);
  }
});

test("Preview cleanup accepts open, closed-unmerged and merged PRs in this repository", () => {
  const parseNumber = workflowFunction(cleanup, "parsePullRequestNumber");
  const eligible = workflowFunction(cleanup, "isCleanupEligiblePullRequest");
  const owned = workflowFunction(cleanup, "isOwnedPreviewDeployment");
  const repository = "owner/repo";
  assert.equal(parseNumber("52"), 52);
  for (const value of ["", "0", "-1", "52abc", "1.5", undefined]) {
    assert.throws(() => parseNumber(value), /valid positive PR number/);
  }
  for (const state of ["open", "closed"]) {
    for (const merged of [false, true]) {
      assert.equal(eligible({ state, merged, base: { ref: "main", repo: { full_name: repository } } }, repository), true);
    }
  }
  assert.equal(eligible({ state: "closed", merged: true, base: { ref: "main", repo: { full_name: "other/repo" } } }, repository), false);
  const deployment = { environment: "cloudflare-preview/pr-52", payload: { schema: 1, repository, pr_number: 52, project_id: "idea-garden", worker_name: "idea-garden", preview_name: "pr-52" } };
  assert.equal(owned(deployment, repository, 52), true);
  assert.equal(owned({ ...deployment, payload: { ...deployment.payload, repository: "other/repo" } }, repository, 52), false);
  assert.equal(owned({ ...deployment, payload: { ...deployment.payload, pr_number: 51 } }, repository, 52), false);
  assert.equal(owned({ ...deployment, payload: { ...deployment.payload, worker_name: "other-worker" } }, repository, 52), false);
  assert.equal(owned({ ...deployment, payload: "not-json" }, repository, 52), false);
});

test("release tagging accepts only merged same-repository PRs targeting main", () => {
  const eligible = workflowFunction(releaseTags, "isEligibleReleasePullRequest");
  const repository = "owner/repo";
  const valid = { merged: true, base: { ref: "main", repo: { full_name: repository } }, head: { sha: "a".repeat(40), repo: { full_name: repository } }, merge_commit_sha: "b".repeat(40) };
  assert.equal(eligible(valid, repository), true);
  assert.equal(eligible({ ...valid, merged: false }, repository), false);
  assert.equal(eligible({ ...valid, base: { ...valid.base, ref: "release" } }, repository), false);
  assert.equal(eligible({ ...valid, base: { ...valid.base, repo: { full_name: "other/repo" } } }, repository), false);
  assert.equal(eligible({ ...valid, head: { ...valid.head, repo: { full_name: "fork/repo" } } }, repository), false);
  assert.equal(eligible({ ...valid, merge_commit_sha: null }, repository), false);
});


test("Preview cleanup is restricted to the default branch for manual dispatch and ignores only the exact missing-resource error", () => {
  const allowedRef = workflowFunction(cleanup, "isDefaultBranchDispatch");
  assert.equal(allowedRef("workflow_dispatch", "refs/heads/main", "main"), true);
  assert.equal(allowedRef("workflow_dispatch", "refs/heads/feature", "main"), false);
  assert.equal(allowedRef("pull_request_target", "refs/pull/53/merge", "main"), true);
  const match = cleanup.match(/          is_missing_preview_error\(\) \{\n([\s\S]*?)          \}/);
  assert.ok(match, "cleanup workflow must define the missing-Preview classifier");
  const shellFunction = "is_missing_preview_error() {\n" + match[1] + "\n}";
  const isMissing = output => {
    try {
      execFileSync("bash", ["-c", shellFunction + "\nis_missing_preview_error \"$1\"", "test", output]);
      return true;
    } catch (error) {
      if (error.status === 1) return false;
      throw error;
    }
  };
  assert.equal(isMissing("Preview not found. [code: 10025]"), true);
  assert.equal(isMissing("Cloudflare API authentication failed"), false);
  assert.equal(isMissing("Worker not found. [code: 10025]"), false);
  assert.equal(isMissing("Network request failed: endpoint not found"), false);
});

test("workflow display names and Preview command stay aligned without legacy cleanup", () => {
  assert.match(cleanup, /^name: Cleanup preview$/m);
  assert.match(preview, /^name: Deploy preview$/m);
  assert.match(production, /^name: Deploy production$/m);
  assert.match(preview, /startsWith\(github\.event\.comment\.body, '\/deploy-preview '\)/);
  assert.match(preview, /Use exactly \/deploy-preview <project-id>/);
  assert.doesNotMatch(cleanup, /cleanup_legacy_worker|legacy PR-wide|pr-\$PR_NUMBER/);
  assert.doesNotMatch(cleanup, /wrangler preview delete/);
  assert.match(cleanup, /function isDefaultBranchDispatch/);
});

test("release-tag dispatch requires the default branch and only the newest exact PR validation can authorize tagging", () => {
  const allowedRef = workflowFunction(releaseTags, "isDefaultBranchDispatch");
  const latestValidation = workflowFunction(releaseTags, "latestSuccessfulPrValidationCheck");
  assert.equal(allowedRef("workflow_dispatch", "refs/heads/main", "main"), true);
  assert.equal(allowedRef("workflow_dispatch", "refs/heads/release", "main"), false);
  assert.equal(allowedRef("pull_request_target", "refs/pull/53/merge", "main"), true);

  const check = (id, created_at, conclusion = "success", status = "completed", app = "github-actions") => ({
    id, name: "PR validation", created_at, conclusion, status, app: { slug: app }
  });
  const olderSuccess = check(1, "2026-12-01T00:00:00Z");
  const newestSuccess = check(2, "2026-12-02T00:00:00Z");
  assert.equal(latestValidation([olderSuccess, newestSuccess]).id, 2);
  assert.equal(latestValidation([olderSuccess, check(3, "2026-12-03T00:00:00Z", "failure")]), null);
  assert.equal(latestValidation([olderSuccess, check(4, "2026-12-03T00:00:00Z", "success", "in_progress")]), null);
  assert.equal(latestValidation([check(5, "2026-12-03T00:00:00Z", "success", "completed", "third-party")]), null);
  assert.equal(latestValidation([]), null);
});
