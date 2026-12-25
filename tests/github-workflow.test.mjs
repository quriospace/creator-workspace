import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { normalizeCommand, resolveCommandTarget } from "../.github/scripts/resolve-command-target.mjs";
import { extendWorkspaceLockfile, stageIndependentApp } from "../.github/scripts/stage-independent-app.mjs";
import { createCommandReport } from "../.github/scripts/report-command.mjs";
import { runVerification } from "../.github/scripts/verify-diagnostics.mjs";

const root = path.resolve(import.meta.dirname, "..");
const source = file => readFileSync(path.join(root, file), "utf8");
const workflow = () => source(".github/workflows/cw-command.yml");

test("the single platform workflow supports direct commands and reusable calls without automatic validation triggers", async () => {
  const files = (await readdir(path.join(root, ".github/workflows"))).filter(file => /\.ya?ml$/.test(file)).sort();
  assert.deepEqual(files, ["cw-command.yml"]);
  assert.match(workflow(), /issue_comment:/);
  assert.match(workflow(), /workflow_dispatch:/);
  assert.match(workflow(), /workflow_call:/);
  assert.doesNotMatch(workflow(), /^  (?:push|pull_request):/m);
});

test("GitHub workflow retains authorization, exact checkout, permissions and environment selection", () => {
  const command = workflow();
  for (const pattern of [/author_association/, /OWNER.*MEMBER.*COLLABORATOR/s, /pullRequest\.head\.repo\?\.full_name/, /pullRequest\.head\.sha/, /head\.repo\?\.full_name/, /head\.sha/, /contents: read/, /issues: write/, /pull-requests: write/, /actions\/checkout@v4/, /persist-credentials: false/, /PREFERRED_RUNNER/, /Development/, /Production/]) assert.match(command, pattern);
});

test("reusable calls stage the caller app and direct commands keep their own root checkout", () => {
  const command = workflow();
  assert.ok(command.includes("if: ${{ inputs.platform_ref == '' }}"));
  assert.ok(command.includes("if: ${{ inputs.platform_ref != '' }}"));
  assert.ok(command.includes("name: Check out the exact requested revision"));

  assert.ok(command.includes("name: Check out exact application revision"));
  assert.ok(command.includes("path: app-source"));
  assert.ok(source(".github/scripts/stage-independent-app.mjs").includes('"packages/apps/"'));

  assert.ok(command.includes("name: Check out pinned Creator Workspace workflow source"));
  assert.ok(command.indexOf("Set up Node.js for the platform CLI") < command.indexOf("Stage application and extend the pinned workspace lockfile"));
  assert.ok(command.includes("inputs.command != ''"));
  assert.ok(command.includes("name: Stage application and extend the pinned workspace lockfile"));
  assert.ok(command.includes("node .github/scripts/stage-independent-app.mjs"));
  assert.ok(command.includes("npm ci --ignore-scripts --no-audit --no-fund"));
  assert.doesNotMatch(command, /npm install .*package-lock=false|github\.event_name == 'workflow_call'/);
  assert.doesNotMatch(command, /source_mode|prepare-independent-app|\.platform\/|steps\.workspace/);
});

test("GitHub workflow executes the requested command and retains diagnostics without a redundant download", () => {
  const command = workflow();
  assert.match(command, /node \.github\/scripts\/verify-diagnostics\.mjs --directory \.output/);
  assert.match(command, /node \.github\/scripts\/report-command\.mjs/);
  assert.doesNotMatch(command, /root-tests|run-root-tests/);
  assert.doesNotMatch(command, /actions\/download-artifact|download-diagnostics|ARTIFACT_VERIFY_OUTCOME/);
  assert.match(command, /actions\/upload-artifact@v4/);
  assert.match(command, /continue-on-error: true/);
  assert.match(command, /include-hidden-files: true/);
  assert.match(command, /if-no-files-found: error/);
  assert.match(command, /retention-days: 14/);
});



test("workflow_call declares required command and platform revision inputs", () => {
  const command = workflow();
  const call = command.slice(command.indexOf("  workflow_call:"), command.indexOf("permissions:"));
  assert.match(call, /command:[\s\S]*?required: true[\s\S]*?type: string/);
  assert.match(call, /platform_ref:[\s\S]*?required: true[\s\S]*?type: string/);
  assert.match(command, /inputs\.command != ''/);
});

test("command validation accepts cw and slash-cw commands and rejects malformed input", () => {
  assert.equal(normalizeCommand("cw validate packages"), "cw validate packages");
  assert.equal(normalizeCommand("/cw deploy --app sample"), "cw deploy --app sample");
  for (const value of ["", "validate packages", "cw", "cw\ndeploy", "/cw\ndeploy"]) {
    assert.throws(() => normalizeCommand(value), /command/i);
  }
});

test("revision resolution covers issue comments, reusable pull requests and dispatches", () => {
  const comment = resolveCommandTarget({
    eventName: "issue_comment",
    payload: {
      issue: { number: 14, pull_request: { url: "https://api.github.com/repos/base/app/pulls/14" } },
      comment: { body: "/cw test --app sample", author_association: "MEMBER" }
    },
    context: { repo: { owner: "base", repo: "app" } },
    pullRequest: { number: 14, head: { repo: { full_name: "contributor/app" }, sha: "a".repeat(40) } }
  });
  assert.equal(comment.repository, "contributor/app");
  assert.equal(comment.sha, "a".repeat(40));
  assert.equal(comment.commandText, "cw test --app sample");
  assert.equal(comment.prNumber, "14");

  const reusablePr = resolveCommandTarget({
    eventName: "pull_request",
    payload: { number: 22, pull_request: { number: 22, head: { repo: { full_name: "fork/independent-app" }, sha: "b".repeat(40) } } },
    context: { repo: { owner: "fork", repo: "independent-app" } },
    commandInput: "cw validate packages"
  });
  assert.equal(reusablePr.repository, "fork/independent-app");
  assert.equal(reusablePr.sha, "b".repeat(40));

  const dispatch = resolveCommandTarget({
    eventName: "workflow_dispatch",
    payload: { inputs: { command: "cw apps list" } },
    context: { repo: { owner: "base", repo: "app" }, sha: "c".repeat(40) }
  });
  assert.equal(dispatch.repository, "base/app");
  assert.equal(dispatch.sha, "c".repeat(40));
  assert.equal(dispatch.commandText, "cw apps list");
});

test("revision resolution explicitly rejects unauthorized comments, missing PR heads and unsupported events", () => {
  const common = {
    eventName: "issue_comment",
    payload: { issue: { number: 1, pull_request: {} }, comment: { body: "cw test", author_association: "CONTRIBUTOR" } },
    context: { repo: { owner: "base", repo: "app" } },
    pullRequest: { number: 1, head: { repo: { full_name: "fork/app" }, sha: "d".repeat(40) } }
  };
  assert.throws(() => resolveCommandTarget(common), /Only repository owners/);
  assert.throws(() => resolveCommandTarget({ ...common, eventName: "schedule" }), /Unsupported workflow event/);
  assert.throws(() => resolveCommandTarget({ ...common, eventName: "pull_request_target" }), /Unsupported workflow event/);
  assert.throws(() => resolveCommandTarget({ ...common, pullRequest: null }), /pull request head/);
  assert.throws(() => resolveCommandTarget({
    eventName: "pull_request",
    payload: { pull_request: { head: { repo: null, sha: "e".repeat(40) } } },
    commandInput: "cw test"
  }), /repository/);
});

test("workspace lock extension adds an exact app workspace entry and refuses unlocked dependencies", () => {
  const lockfile = {
    lockfileVersion: 3,
    packages: {
      "": { workspaces: ["packages/*", "packages/*/*"] },
      "node_modules/esbuild": { version: "0.25.10" }
    }
  };
  const packageJson = {
    name: "@creator-workspace/app-example",
    version: "1.0.0",
    dependencies: { esbuild: "^0.25.0" }
  };
  extendWorkspaceLockfile({ packageJson, lockfile, appId: "example" });
  assert.deepEqual(lockfile.packages["packages/apps/example"].dependencies, { esbuild: "^0.25.0" });
  assert.deepEqual(lockfile.packages["node_modules/@creator-workspace/app-example"], {
    resolved: "packages/apps/example", link: true
  });
  assert.throws(() => extendWorkspaceLockfile({
    packageJson: { ...packageJson, dependencies: { "new-dependency": "^1.0.0" } },
    lockfile: { lockfileVersion: 3, packages: { "": {} } },
    appId: "example"
  }), /not present in the pinned platform lockfile/);
});

test("app staging validates platform pin and updates the workspace lockfile before moving source", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "cw-stage-app-"));
  const sourceDirectory = path.join(directory, "app-source");
  const workspaceRoot = path.join(directory, "platform");
  const platformRef = "f".repeat(40);
  try {
    await mkdir(sourceDirectory, { recursive: true });
    await mkdir(path.join(workspaceRoot, "packages", "apps"), { recursive: true });
    await writeFile(path.join(sourceDirectory, "package.json"), JSON.stringify({
      name: "@creator-workspace/app-example", version: "1.0.0",
      creatorWorkspace: { contractVersion: 2, id: "example" },
      dependencies: { esbuild: "^0.25.0" }
    }));
    await writeFile(path.join(sourceDirectory, ".creator-platform.json"), JSON.stringify({
      repository: "quriospace/creator-workspace", ref: platformRef, appId: "example"
    }));
    await writeFile(path.join(workspaceRoot, "package-lock.json"), JSON.stringify({
      lockfileVersion: 3, packages: {
        "": { workspaces: ["packages/*", "packages/*/*"] },
        "node_modules/esbuild": { version: "0.25.10" }
      }
    }));
    const result = await stageIndependentApp({ workspaceRoot, sourceDirectory, platformRef });
    assert.equal(result.appId, "example");
    assert.equal(await readFile(path.join(workspaceRoot, "packages/apps/example/package.json"), "utf8") !== "", true);
    const lock = JSON.parse(await readFile(path.join(workspaceRoot, "package-lock.json"), "utf8"));
    assert.ok(lock.packages["packages/apps/example"]);
    assert.ok(lock.packages["node_modules/@creator-workspace/app-example"].link);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("command report separates operation success from diagnostics retention", async () => {
  const report = await createCommandReport({
    COMMAND_TEXT: "cw validate packages",
    PREPARE_OUTCOME: "success",
    EXECUTE_OUTCOME: "success",
    DIAGNOSTICS_OUTCOME: "failure",
    UPLOAD_OUTCOME: "failure"
  });
  assert.equal(report.success, true);
  assert.equal(report.diagnostics.verified, false);
  assert.equal(report.diagnostics.artifactUploaded, false);
  assert.ok(report.lines.includes("Command result: success"));
  assert.ok(report.lines.includes("Diagnostics verification: failure"));
});

test("only command execution receives deployment and database credentials", () => {
  const command = workflow();
  const install = command.slice(command.indexOf("      - name: Install the declared workspace dependency graph"), command.indexOf("      - name: Let the platform CLI"));
  const prepare = command.slice(command.indexOf("      - name: Let the platform CLI"), command.indexOf("      - name: Execute the command"));
  assert.doesNotMatch(install + prepare, /secrets\./);
  const execute = command.slice(command.indexOf("      - name: Execute the command"), command.indexOf("      - name: Verify command diagnostics"));
  assert.match(execute, /CLOUDFLARE_API_TOKEN: \$\{\{ secrets\.CLOUDFLARE_API_TOKEN \}\}/);
  assert.match(execute, /SUPABASE_SERVICE_ROLE_KEY: \$\{\{ secrets\.SUPABASE_SERVICE_ROLE_KEY \}\}/);
  assert.match(execute, /DATA_DATABASE_URL: \$\{\{ secrets\.DATA_DATABASE_URL \}\}/);
  assert.match(command, /Could not post the required PR result comment/);
});

test("command reporting accepts application-list results without operation status and enforces operation results", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "cw-command-report-"));
  const resultFile = path.join(directory, "result.json");
  const outcomes = {
    PREPARE_OUTCOME: "success",
    EXECUTE_OUTCOME: "success",
    DIAGNOSTICS_OUTCOME: "success",
    UPLOAD_OUTCOME: "success",
    SHA: "revision"
  };
  try {
    await writeFile(resultFile, JSON.stringify([{ id: "idea-garden" }]));
    const applications = await createCommandReport({
      ...outcomes,
      COMMAND_TEXT: "cw apps list",
      RESULT_FILE: resultFile
    });
    assert.equal(applications.success, true);
    assert.equal(applications.resultError, null);

    await writeFile(resultFile, JSON.stringify({ operation: "test", status: "failure" }));
    const failedOperation = await createCommandReport({
      ...outcomes,
      COMMAND_TEXT: "cw test --all",
      RESULT_FILE: resultFile
    });
    assert.equal(failedOperation.success, false);
    assert.equal(failedOperation.resultError, null);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("the real CLI prepare/execute path produces diagnostics accepted by the GitHub command report", async () => {
  const outputRoot = path.join(root, ".output");
  await mkdir(outputRoot, { recursive: true });
  const id = randomUUID();
  const outputDirectory = await mkdtemp(path.join(outputRoot, "github-workflow-e2e-"));
  const resultFile = path.join(outputRoot, "github-workflow-e2e-result-" + id + ".json");
  const cli = path.join(root, "packages/platform/cli/bin/cw.mjs");
  const commandText = "cw validate packages --contracts-only --output-dir " +
    path.relative(root, outputDirectory).split(path.sep).join("/");
  const environment = {
    PATH: process.env.PATH || "",
    ...(process.env.HOME ? { HOME: process.env.HOME } : {}),
    ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
    ...(process.env.TEMP ? { TEMP: process.env.TEMP } : {}),
    ...(process.env.TMP ? { TMP: process.env.TMP } : {}),
    ...(process.env.TMPDIR ? { TMPDIR: process.env.TMPDIR } : {}),
    CI: "true",
    GITHUB_ACTIONS: "true",
    SOURCE_COMMIT: "workflow-e2e-test",
    CW_RESULT_FILE: resultFile
  };
  const invoke = args => {
    const result = spawnSync(process.execPath, [cli, ...args], {
      cwd: root,
      env: environment,
      encoding: "utf8",
      timeout: 120000
    });
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, 0, [result.stdout, result.stderr].filter(Boolean).join("\\n"));
    return result;
  };

  try {
    invoke(["command", "prepare", "--text", commandText]);
    invoke(["command", "execute", "--text", commandText]);

    const operationResult = JSON.parse(await readFile(resultFile, "utf8"));
    assert.equal(operationResult.contractsOnly, true);
    assert.ok(Array.isArray(operationResult.packages));
    const diagnostics = await runVerification({ directory: outputDirectory });
    assert.ok(diagnostics.runCount > 0);

    const report = await createCommandReport({
      COMMAND_TEXT: commandText,
      SHA: "workflow-e2e-test",
      RESULT_FILE: resultFile,
      PREPARE_OUTCOME: "success",
      EXECUTE_OUTCOME: "success",
      DIAGNOSTICS_OUTCOME: "success",
      UPLOAD_OUTCOME: "success"
    });
    assert.equal(report.success, true);
    assert.equal(report.diagnostics.verified, true);
    assert.equal(report.diagnostics.artifactUploaded, true);
    assert.equal(report.resultError, null);
  } finally {
    await rm(outputDirectory, { recursive: true, force: true });
    await rm(resultFile, { force: true });
  }
});
