import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { createCommandReport } from "../.github/scripts/report-command.mjs";
import { runVerification } from "../.github/scripts/verify-diagnostics.mjs";
import { prepareIndependentApp } from "../.github/scripts/prepare-independent-app.mjs";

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
  for (const pattern of [/author_association/, /OWNER.*MEMBER.*COLLABORATOR/s, /repository !== context\.repo\.owner/, /sha = pr\.head\.sha/, /sha = context\.sha/, /contents: read/, /issues: write/, /pull-requests: write/, /actions\/checkout@v4/, /persist-credentials: false/, /PREFERRED_RUNNER/, /Development/, /Production/]) assert.match(command, pattern);
});

test("the reusable workflow stages external apps into the pinned platform workspace", () => {
  const command = workflow();
  for (const pattern of [
    /source_mode:/,
    /platform_ref:/,
    /path: app-source/,
    /prepare-independent-app\.mjs/,
    /repository: quriospace\/creator-workspace/,
    /path: \.platform/,
    /path: \.platform\/packages\/apps\/\$\{\{ steps\.config\.outputs\.app_id \}\}/,
    /npm install --ignore-scripts --no-audit --no-fund --package-lock=false/,
    /npm ci --ignore-scripts --no-audit --no-fund/,
    /steps\.workspace\.outputs\.directory/
  ]) assert.match(command, pattern);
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

test("independent app validation requires a matching contract ID and pinned platform revision", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "cw-independent-app-"));
  const platformRef = "7de174cb9d86a2031d724176f8adaf74fe24117d";
  try {
    await writeFile(path.join(directory, ".creator-platform.json"), JSON.stringify({
      repository: "quriospace/creator-workspace",
      ref: platformRef,
      appId: "starter-app"
    }));
    await writeFile(path.join(directory, "package.json"), JSON.stringify({
      name: "@example/starter-app",
      creatorWorkspace: { contractVersion: 2, id: "starter-app" }
    }));
    assert.deepEqual(await prepareIndependentApp({ directory, platformRef }), {
      appId: "starter-app",
      platformRef
    });
    await assert.rejects(
      prepareIndependentApp({ directory, platformRef: "0000000000000000000000000000000000000000" }),
      /must match/
    );
    await writeFile(path.join(directory, "package.json"), JSON.stringify({
      creatorWorkspace: { contractVersion: 2, id: "different-app" }
    }));
    await assert.rejects(prepareIndependentApp({ directory, platformRef }), /ID must match/);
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
  const install = command.slice(command.indexOf("      - name: Install monorepo workspace dependencies"), command.indexOf("      - name: Let the platform CLI"));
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
