import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  createIntegrityPlan,
  loadIntegrityPlugins,
  renderIntegrityReport
} from "../scripts/integrity.mjs";
import { runSteps } from "../scripts/runner.mjs";

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-integrity-"));
  await mkdir(path.join(root, "packages", "apps", "idea-garden"), { recursive: true });
  await mkdir(path.join(root, "packages", "apps", "identity-hub"), { recursive: true });
  await writeFile(path.join(root, "package.json"), JSON.stringify({
    scripts: { "deploy:idea-garden:dry-run": "node scripts/deploy.mjs", "deploy:identity-hub:dry-run": "node scripts/deploy.mjs" },
    creatorWorkspace: { applications: { roots: ["packages/apps"] } }
  }));
  await writeFile(path.join(root, "packages", "apps", "idea-garden", "package.json"), JSON.stringify({
    creatorWorkspaceApp: {
      contractVersion: 2, id: "idea-garden",
      deployment: { profiles: { preview: { runtimeBindings: { variables: ["SOURCE_COMMIT", "SUPABASE_URL"], secrets: ["SUPABASE_SERVICE_ROLE_KEY"] } } } },
      migrations: { provider: "example" }
    }
  }));
  await writeFile(path.join(root, "packages", "apps", "identity-hub", "package.json"), JSON.stringify({
    creatorWorkspaceApp: {
      contractVersion: 2, id: "identity-hub",
      deployment: { profiles: { preview: { runtimeBindings: { variables: ["IDENTITY_PROVIDER_URL"], secrets: ["IDENTITY_COOKIE_SECRET"] } } } }
    }
  }));
  return root;
}

test("integrity plan covers npm, CW validation, application operations and dry runs", async () => {
  const root = await fixture();
  try {
    const checks = await createIntegrityPlan({ workspaceRoot: root, environment: {}, platform: "linux" });
    const ids = checks.map(check => check.id);
    for (const id of [
      "npm-dependency-dry-run", "npm-root-tests", "npm-package-contract-tests", "npm-cw-entrypoint",
      "cw-package-contracts", "cw-package-validation", "cw-application-tests", "cw-application-builds",
      "npm-preview-dry-run-idea-garden", "npm-preview-dry-run-identity-hub", "cw-migration-plan-idea-garden"
    ]) assert.ok(ids.includes(id), "missing integrity check: " + id);
    assert.equal(checks.find(check => check.id === "npm-preview-dry-run-idea-garden").skipStatus, "blocked");
    assert.equal(checks.find(check => check.id === "cw-migration-plan-idea-garden").skipStatus, "blocked");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("integrity plugins can inject additional checks and must remain repository-local", async () => {
  const root = await fixture();
  try {
    await writeFile(path.join(root, "extra-checks.mjs"), "export const checks = [{ id: 'extra-smoke', label: 'Extra smoke check', command: 'node', args: ['--version'] }];\n");
    const plugins = await loadIntegrityPlugins(["extra-checks.mjs"], root);
    assert.equal(plugins.length, 1);
    const plan = await createIntegrityPlan({ workspaceRoot: root, pluginChecks: plugins });
    assert.ok(plan.some(check => check.id === "extra-smoke"));
    await assert.rejects(() => loadIntegrityPlugins(["../outside.mjs"], root), /inside the repository/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("integrity check IDs and command descriptors are validated", async () => {
  const root = await fixture();
  try {
    await assert.rejects(() => createIntegrityPlan({
      workspaceRoot: root,
      pluginChecks: [{ id: "npm-root-tests", label: "duplicate", command: "node" }]
    }), /Duplicate integrity check id/);
    await assert.rejects(() => createIntegrityPlan({
      workspaceRoot: root,
      pluginChecks: [{ id: "invalid-check", label: "missing command" }]
    }), /requires a command/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rendered integrity report distinguishes failures and blocked checks", () => {
  const report = renderIntegrityReport({
    status: "blocked",
    startedAt: "start",
    completedAt: "end",
    counts: { passed: 2, failed: 0, blocked: 1, skipped: 1 },
    steps: [
      { status: "passed", category: "npm", label: "Root tests" },
      { status: "blocked", category: "cw dry run", label: "Migration plan", reason: "DATA_DATABASE_URL is unavailable." },
      { status: "skipped", category: "optional", label: "Optional check", reason: "Not requested." }
    ]
  });
  assert.match(report, /\*\*Result:\*\* BLOCKED/);
  assert.match(report, /DATA_DATABASE_URL is unavailable/);
  assert.ok(report.includes("| 2 | 0 | 1 | 1 | 3 |"));
});

test("runSteps continues after failures and records blocked checks without executing them", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-integrity-runner-"));
  const calls = [];
  try {
    const result = await runSteps({
      name: "integrity-test",
      workspaceRoot: root,
      outputDirectory: ".output",
      continueOnError: true,
      steps: [
        { id: "failure", label: "Expected failure", command: "fake", args: [] },
        { id: "blocked", label: "Credential-gated check", command: "fake", args: [], skipStatus: "blocked", skipReason: "Credentials unavailable." },
        { id: "success", label: "Runs after failure", command: "fake", args: [] }
      ],
      execute: command => {
        calls.push(command);
        return { status: calls.length === 1 ? 1 : 0, stdout: "", stderr: "" };
      },
      write: () => {},
      stdout: { write: () => {} },
      stderr: { write: () => {} }
    });
    assert.equal(calls.length, 2);
    assert.deepEqual(result.summary.steps.map(step => step.status), ["failed", "blocked", "passed"]);
    assert.equal(result.summary.status, "failure");
    assert.equal(result.success, false);
    const saved = JSON.parse(await readFile(result.summaryFile, "utf8"));
    assert.equal(saved.counts.failed, 1);
    assert.equal(saved.counts.blocked, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
