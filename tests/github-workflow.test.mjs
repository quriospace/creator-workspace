import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { createCommandReport } from "../.github/scripts/report-command.mjs";
import { runVerification } from "../.github/scripts/verify-diagnostics.mjs";
import { runRootTests } from "../scripts/run-root-tests.mjs";

const root = path.resolve(import.meta.dirname, "..");
const source = file => readFileSync(path.join(root, file), "utf8");
const workflow = () => source(".github/workflows/cw-command.yml");

test("the single platform workflow is manual and PR-comment triggered, not push or pull_request triggered", async () => {
  const files = (await readdir(path.join(root, ".github/workflows"))).filter(file => /\.ya?ml$/.test(file)).sort();
  assert.deepEqual(files, ["cw-command.yml"]);
  assert.match(workflow(), /issue_comment:/);
  assert.match(workflow(), /workflow_dispatch:/);
  assert.doesNotMatch(workflow(), /^  (?:push|pull_request):/m);
});

test("GitHub workflow retains authorization, exact checkout, permissions and environment selection", () => {
  const command = workflow();
  for (const pattern of [/author_association/, /OWNER.*MEMBER.*COLLABORATOR/s, /repository !== context\.repo\.owner/, /sha = pr\.head\.sha/, /sha = context\.sha/, /contents: read/, /issues: write/, /pull-requests: write/, /actions\/checkout@v4/, /persist-credentials: false/, /PREFERRED_RUNNER/, /Development/, /Production/]) assert.match(command, pattern);
});

test("GitHub workflow delegates diagnostics verification and reporting to GitHub-only scripts", () => {
  const command = workflow();
  assert.match(command, /node \.github\/scripts\/verify-diagnostics\.mjs --directory \.output/);
  assert.match(command, /node \.github\/scripts\/verify-diagnostics\.mjs --directory "\$ARTIFACT_DIRECTORY" --compare/);
  assert.match(command, /node \.github\/scripts\/report-command\.mjs/);
  assert.ok(command.includes('run: node scripts/run-root-tests.mjs --command "$CW_COMMAND_TEXT"'));
  assert.ok(!command.includes("startsWith(steps.target.outputs.command_text, 'cw validate packages')"));
  assert.doesNotMatch(command, /createHash|manifest\.storageErrors|manifest\.eventCount|function files\(/);
  assert.match(command, /actions\/upload-artifact@v4/);
  assert.match(command, /actions\/download-artifact@v4/);
  const download = command.slice(command.indexOf("      - name: Download uploaded diagnostics"), command.indexOf("      - name: Verify uploaded artifact contents"));
  assert.ok(download.includes("artifact-ids: ${{ steps.upload-diagnostics.outputs.artifact-id }}"));
  assert.doesNotMatch(download, /^\s+name:/m);
  assert.match(command, /include-hidden-files: true/);
  assert.match(command, /if-no-files-found: error/);
});

test("root integration suite selection is shared, exact and cross-platform", () => {
  let invocation;
  const run = runRootTests({
    commandText: "cw validate packages --group all",
    environment: { PATH: "/usr/bin" },
    execute: (...args) => { invocation = args; return { status: 0, stdout: "", stderr: "" }; }
  });
  assert.equal(run.outcome, "success");
  const failed = runRootTests({
    commandText: "cw validate packages",
    execute: () => ({ status: 1, stdout: "", stderr: "failed" })
  });
  assert.equal(failed.outcome, "failure");
  assert.equal(invocation[0], "npm");
  assert.deepEqual(invocation[1], ["test"]);
  assert.equal(invocation[2].shell, false);

  for (const commandText of ["cw apps list", "cw validate packages-extra", "cw test --all"]) {
    const skipped = runRootTests({ commandText, execute: () => { throw new Error("must not execute"); } });
    assert.equal(skipped.outcome, "skipped");
  }
  const windows = runRootTests({
    commandText: "/cw validate packages",
    platform: "win32",
    execute: (...args) => { invocation = args; return { status: 0, stdout: "", stderr: "" }; }
  });
  assert.equal(windows.outcome, "success");
  assert.equal(invocation[0], "npm.cmd");
  assert.equal(invocation[2].shell, true);
});

test("root test failure is reflected in the command report", async () => {
  const report = await createCommandReport({
    COMMAND_TEXT: "cw validate packages",
    ROOT_TEST_OUTCOME: "failure",
    PREPARE_OUTCOME: "success",
    EXECUTE_OUTCOME: "success",
    DIAGNOSTICS_OUTCOME: "success",
    UPLOAD_OUTCOME: "success",
    DOWNLOAD_OUTCOME: "success",
    ARTIFACT_VERIFY_OUTCOME: "success"
  });
  assert.equal(report.success, false);
  assert.ok(report.lines.includes("Root workspace tests: failure"));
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
    DOWNLOAD_OUTCOME: "success",
    ARTIFACT_VERIFY_OUTCOME: "success",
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

test("the real CLI prepare/execute path produces diagnostics accepted by the GitHub report and artifact verifier", async () => {
  const outputRoot = path.join(root, ".output");
  await mkdir(outputRoot, { recursive: true });
  const id = randomUUID();
  const outputDirectory = await mkdtemp(path.join(outputRoot, "github-workflow-e2e-"));
  const downloadedDirectory = path.join(outputRoot, "github-workflow-e2e-download-" + id);
  const resultFile = path.join(outputRoot, "github-workflow-e2e-result-" + id + ".json");
  const diagnosticsReport = path.join(outputRoot, "github-workflow-e2e-diagnostics-" + id + ".json");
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
    const beforeUpload = await runVerification({
      directory: outputDirectory,
      report: diagnosticsReport
    });
    assert.ok(beforeUpload.runCount > 0);

    await cp(outputDirectory, downloadedDirectory, { recursive: true });
    const afterDownload = await runVerification({
      directory: downloadedDirectory,
      compare: diagnosticsReport
    });
    assert.equal(afterDownload.digest, beforeUpload.digest);

    const report = await createCommandReport({
      COMMAND_TEXT: commandText,
      SHA: "workflow-e2e-test",
      RESULT_FILE: resultFile,
      PREPARE_OUTCOME: "success",
      EXECUTE_OUTCOME: "success",
      DIAGNOSTICS_OUTCOME: "success",
      UPLOAD_OUTCOME: "success",
      DOWNLOAD_OUTCOME: "success",
      ARTIFACT_VERIFY_OUTCOME: "success"
    });
    assert.equal(report.success, true);
    assert.equal(report.resultError, null);
  } finally {
    await rm(outputDirectory, { recursive: true, force: true });
    await rm(downloadedDirectory, { recursive: true, force: true });
    await rm(resultFile, { force: true });
    await rm(diagnosticsReport, { force: true });
  }
});
