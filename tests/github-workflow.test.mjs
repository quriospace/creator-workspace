import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { createCwCommandReport } from "../.github/actions/create-report/create-cw-command-report.mjs";
import { createCommandReport } from "../.github/actions/create-report/index.mjs";

const root = path.resolve(import.meta.dirname, "..");
const source = file => readFileSync(path.join(root, file), "utf8");
const workflow = () => source(".github/workflows/run-cw-command.yml");
const npmWorkflow = () => source(".github/workflows/run-npm-command.yml");

test("one entry point routes both events to the correct reusable command workflow", async () => {
  const files = (await (await import("node:fs/promises")).readdir(path.join(root, ".github/workflows"))).filter(file => /\.ya?ml$/.test(file)).sort();
  assert.deepEqual(files, ["run-command.yml", "run-cw-command.yml", "run-npm-command.yml"]);
  const entry = source(".github/workflows/run-command.yml");
  assert.match(entry, /issue_comment:/);
  assert.match(entry, /workflow_dispatch:/);
  assert.match(entry, /run-cw-command\.yml@main/);
  assert.match(entry, /run-npm-command\.yml@main/);
  assert.doesNotMatch(entry, /workflow-dispatch|issue-comment/);
  assert.match(workflow(), /workflow_call:/);
  assert.doesNotMatch(workflow(), /^  (?:push|pull_request):/m);

  const commentJobs = entry.slice(entry.indexOf("  cw-comment:"), entry.indexOf("  cw-manual:"));
  assert.match(commentJobs, /pull-requests: read/);
  assert.doesNotMatch(commentJobs, /pull-requests: write/);
  assert.match(commentJobs, /startsWith\(github\.event\.comment\.body, 'cw '\)/);
  assert.match(commentJobs, /startsWith\(github\.event\.comment\.body, 'npm run '\)/);

  const manualJobs = entry.slice(entry.indexOf("  cw-manual:"), entry.indexOf("  cw-publish:"));
  assert.match(manualJobs, /github\.ref == 'refs\/heads\/main'/);
  assert.match(manualJobs, /startsWith\(inputs\.command, 'cw '\)/);
  assert.match(manualJobs, /startsWith\(inputs\.command, 'npm run '\)/);
  assert.equal((manualJobs.match(/permissions:\n      contents: read\n      pull-requests: read/g) || []).length, 2);
  assert.doesNotMatch(manualJobs, /pull-requests: write/);
  const publishers = entry.slice(entry.indexOf("  cw-publish:"));
  assert.equal((publishers.match(/pull-requests: write/g) || []).length, 2);
  assert.match(publishers, /\.github\/actions\/publish-report@main/);
  assert.doesNotMatch(publishers, /outputs\.sha != ''/);
  assert.equal((publishers.match(/continue-on-error: true/g) || []).length, 2);
  assert.equal((publishers.match(/command:.*github\.event\.comment\.body/g) || []).length, 2);
  assert.match(entry, /^name: Run command$/m);
});

test("Preview deployment enables AI in Wrangler while Production keeps it disabled", () => {
  const command = workflow();
  const preview = JSON.parse(source("packages/apps/idea-garden/wrangler.preview.jsonc"));
  const production = JSON.parse(source("packages/apps/idea-garden/wrangler.jsonc"));
  assert.equal(preview.vars?.AI_ENABLED, "true");
  assert.equal(production.vars?.AI_ENABLED, "false");
  assert.doesNotMatch(command, /^\\s*AI_ENABLED:/m);
  assert.ok(command.includes("CW_EXECUTION_PROFILE: ${{ inputs.event-name == 'issue_comment' && 'preview' || 'production' }}"));
});

test("the reusable workflow centralizes authorization, exact checkout, environment and concurrency", () => {
  const command = workflow();
  const resolver = source(".github/actions/resolve-command/index.mjs");
  for (const pattern of [
    /author-association/,
    /OWNER.*MEMBER.*COLLABORATOR/s,
    /pullRequest\.head\.repo\?\.full_name/,
    /sha = pullRequest\.head\.sha/,
    /GITHUB_SHA/,
    /contents: read/,
    /pull-requests: read/,
    /actions\/checkout@v4/,
    /actions\/setup-node@v4/,
    /node-version: 22/,
    /persist-credentials: false/,
    /PREFERRED_RUNNER/,
    /Development/,
    /Production/,
    /concurrency:/
  ]) assert.match(command + resolver, pattern);
});

test("composite actions provide orchestration without a separate platform-script checkout", () => {
  const command = workflow();
  for (const action of ["resolve-command", "prepare-workspaces"]) {
    assert.match(command, new RegExp("\\.github/actions/" + action + "@main"));
    assert.ok(source(".github/actions/" + action + "/action.yml").includes("using: composite"));
    assert.ok(source(".github/actions/" + action + "/index.mjs").length > 0);
  }
  assert.ok(source(".github/actions/create-report/action.yml").includes("using: composite"));
  assert.ok(source(".github/actions/create-report/index.mjs").length > 0);
  assert.match(command, /\.github\/actions\/create-report@main/);
  assert.match(source(".github/workflows/run-command.yml"), /\.github\/actions\/publish-report@main/);
  assert.doesNotMatch(command, /Check out workflow scripts|github\.job_workflow_sha|\.cw-platform|\.github\/scripts/);
  const preparation = source(".github/actions/prepare-workspaces/index.mjs");
  assert.match(preparation, /git",\s*\[/);
  assert.match(preparation, /"clone", "--depth", "1", "--branch", "main"/);
  assert.match(preparation, /"workspaces", "prepare"/);
  assert.doesNotMatch(preparation, /workspaces", "plan|checkoutWorkspace|CW_TRUSTED_WORKSPACE_ROOTS/);
  assert.match(preparation, /CW_WORKSPACES_BOUNDARY/);
  const workspaceGraph = source("packages/platform/registry/src/workspaces.mjs");
  const workspacePreparation = source("packages/platform/workspaces/src/prepare.mjs");
  assert.match(workspaceGraph, /readWorkspaceManifest/);
  assert.match(workspaceGraph, /inspectWorkspaceReference/);
  assert.match(workspaceGraph, /symbolic-link component/);
  assert.match(workspacePreparation, /git\(cloneArgs\)/);
  assert.match(workspacePreparation, /git\(\["fetch", "--no-tags", "origin", source\.ref\]/);
  assert.match(workspacePreparation, /checkedOutRevision\.toLowerCase\(\) !== source\.ref\.toLowerCase\(\)/);
  assert.match(workspacePreparation, /refusing to trust pre-existing contents/);
  assert.match(workspacePreparation, /core\.hooksPath/);
  assert.match(workspacePreparation, /--ignore-scripts/);
  assert.doesNotMatch(source("packages/platform/cli/src/commands/workspaces.mjs"), /spawnSync|git clone|readWorkspaceManifest/);
  const pathSafety = source(".github/actions/prepare-workspaces/path-safety.mjs");
  assert.match(pathSafety, /await lstat\(current\)/);
  assert.match(pathSafety, /await realpath\(current\)/);
  assert.match(pathSafety, /await mkdir\(current\)/);
  assert.doesNotMatch(source(".github/actions/prepare-workspaces/action.yml"), /GITHUB_TOKEN|CREATOR_WORKSPACE_READ_TOKEN/);
});

test("pinned workspace commits reachable only from non-default branches are fetched explicitly", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "cw-workspace-sha-fetch-"));
  const remote = path.join(directory, "remote.git");
  const working = path.join(directory, "working");
  const clone = path.join(directory, "clone");
  const git = (args, cwd) => {
    const result = spawnSync("git", args, { cwd, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    return result.stdout.trim();
  };

  try {
    await mkdir(working, { recursive: true });
    git(["init", "--bare", remote]);
    git(["init", working]);
    git(["config", "user.name", "Creator Workspace Tests"], working);
    git(["config", "user.email", "tests@example.invalid"], working);
    await writeFile(path.join(working, "revision.txt"), "main\n");
    git(["add", "revision.txt"], working);
    git(["commit", "-m", "main revision"], working);
    git(["branch", "-M", "main"], working);
    git(["remote", "add", "origin", remote], working);
    git(["push", "-u", "origin", "main"], working);

    git(["checkout", "-b", "feature/pinned-revision"], working);
    await writeFile(path.join(working, "revision.txt"), "feature\n");
    git(["commit", "-am", "feature-only revision"], working);
    git(["push", "-u", "origin", "feature/pinned-revision"], working);
    const requestedSha = git(["rev-parse", "HEAD"], working);

    git(["clone", "--no-checkout", "--depth", "1", "--branch", "main", "file://" + remote, clone]);
    const missing = spawnSync("git", ["cat-file", "-e", requestedSha + "^{commit}"], {
      cwd: clone,
      encoding: "utf8"
    });
    assert.notEqual(missing.status, 0, "feature commit should not be present in the shallow main clone");

    git(["fetch", "--no-tags", "origin", requestedSha], clone);
    git(["checkout", "--detach", "FETCH_HEAD"], clone);
    assert.equal(git(["rev-parse", "HEAD"], clone), requestedSha);
    assert.equal(await readFile(path.join(clone, "revision.txt"), "utf8"), "feature\n");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("cw command execution never injects root tests", () => {
  assert.doesNotMatch(workflow(), /root-tests|ROOT_TEST_OUTCOME|root-test-outcome|npm test/);
});

test("npm command workflow prepares registered workspaces before running the declared script", () => {
  const command = npmWorkflow();
  assert.ok(command.includes("repository-name: ${{ steps.target.outputs['repository-name'] }}"));
  assert.ok(command.includes("path: workspaces/${{ needs.resolve.outputs['repository-name'] }}"));
  assert.ok(command.includes("uses: quriospace/creator-workspace/.github/actions/prepare-workspaces@main"));
  assert.ok(command.includes("primary: workspaces/${{ needs.resolve.outputs['repository-name'] }}"));
  assert.ok(command.includes("working-directory: ${{ steps.workspaces.outputs.primary }}"));
  assert.ok(command.indexOf("prepare-workspaces@main") < command.indexOf("run-npm-command@main"));
  assert.ok(command.includes("permissions: {}"));
  assert.doesNotMatch(command, /environment:|CLOUDFLARE_|SUPABASE_|IDENTITY_COOKIE_SECRET/);
  const runner = source(".github/actions/run-npm-command/index.mjs");
  assert.ok(runner.includes("runDeclaredNpmCommand({ command,"));
  assert.ok(runner.includes("Object.hasOwn(manifest.scripts, command)"));
  assert.ok(runner.includes('spawnSync("npm", ["run", command]'));
  assert.ok(runner.includes("Dependency installation: completed by workspace preparation"));
  assert.equal(runner.includes('spawnSync("npm", ["install"'), false);
  assert.equal(runner.includes('spawnSync("npm", ["ci"'), false);
  assert.equal(runner.includes("shell: true"), false);
  assert.equal(runner.includes("eval("), false);
  assert.equal(runner.includes("exec("), false);
});
test("diagnostics verification is a platform CLI command and artifact retention remains native", () => {
  const command = workflow();
  assert.match(command, /command run --text "\$CW_COMMAND"/);
  assert.doesNotMatch(command, /diagnostics verify --directory \.output/);
  assert.match(command, /actions\/upload-artifact@v4/);
  assert.match(command, /continue-on-error: true/);
  assert.match(command, /include-hidden-files: true/);
  assert.match(command, /if-no-files-found: error/);
  assert.match(command, /retention-days: 14/);
  assert.match(command, /name: Download caller source[\s\S]*?uses: actions\/download-artifact@v4/);
  assert.doesNotMatch(command, /Download command report/);
  assert.match(source(".github/workflows/run-command.yml"), /name: Download CW command report[\s\S]*?uses: actions\/download-artifact@v4/);
  assert.doesNotMatch(command, /download-diagnostics|ARTIFACT_VERIFY_OUTCOME/);
});

test("GitHub tokens are confined to trusted resolution and publishing actions", () => {
  const command = workflow();
  const executeJob = command.slice(command.indexOf("\n  execute:\n"));
  const prepareAction = source(".github/actions/prepare-workspaces/action.yml");
  assert.match(command, /^  execute:\n[\s\S]*?^    permissions: \{\}/m);
  assert.doesNotMatch(executeJob, /GITHUB_TOKEN|CREATOR_WORKSPACE_READ_TOKEN/);
  assert.doesNotMatch(prepareAction, /GITHUB_TOKEN|CREATOR_WORKSPACE_READ_TOKEN/);
  assert.equal(command.split("token: ${{ secrets.GITHUB_TOKEN }}").length - 1, 1);
  const entry = source(".github/workflows/run-command.yml");
  assert.equal(entry.split("token: ${{ secrets.GITHUB_TOKEN }}").length - 1, 2);
  assert.ok(source(".github/actions/resolve-command/action.yml").includes("GITHUB_TOKEN: ${{ inputs.token }}"));
  assert.ok(source(".github/actions/publish-report/action.yml").includes("GITHUB_TOKEN: ${{ inputs.token }}"));
  assert.match(source(".github/actions/prepare-workspaces/index.mjs"), /--ignore-scripts/);
  assert.match(source(".github/actions/prepare-workspaces/index.mjs"), /"workspaces",\s*"prepare"/);
  assert.match(source("packages/platform/cli/src/commands/workspaces.mjs"), /prepareWorkspaces/);
  assert.match(source("packages/platform/workspaces/src/prepare.mjs"), /--ignore-scripts/);
  assert.match(source("packages/platform/registry/src/workspaces.mjs"), /discoverWorkspaceRoots/);
  assert.doesNotMatch(command, /secrets\.inherit/);
});
test("CW and npm reports both use the shared report action pinned to main", () => {
  assert.match(workflow(), /\.github\/actions\/create-report@main/);
  assert.match(workflow(), /Create command report/);
  assert.doesNotMatch(workflow(), /Create command report from the caller revision/);
  assert.doesNotMatch(workflow(), /\.github\/actions\/create-report\/index\.mjs/);
  assert.match(npmWorkflow(), /\.github\/actions\/create-report@main/);
  assert.doesNotMatch(workflow(), /create-cw-report/);
  assert.doesNotMatch(npmWorkflow(), /create-cw-report/);
  assert.match(source(".github/workflows/run-command.yml"), /\.github\/actions\/publish-report@main/);
  assert.doesNotMatch(workflow(), /\.github\/actions\/publish-report@main/);
  assert.doesNotMatch(npmWorkflow(), /\.github\/actions\/publish-report@main/);
  assert.match(workflow(), /report-type: cw/);
  assert.match(npmWorkflow(), /report-type: npm/);
  assert.match(npmWorkflow(), /input-report-file:/);
});

test("npm report creation validates its input and preserves its outcome", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "shared-command-report-"));
  const dataFile = path.join(directory, "input.json");
  try {
    await writeFile(dataFile, JSON.stringify({
      title: "npm command", success: true, lines: ["Command: npm run test", "Command result: success"]
    }));
    const report = await createCommandReport({
      REPORT_TYPE: "npm",
      INPUT_REPORT_FILE: dataFile,
      SHA: "revision",
      WORKFLOW_RUN_URL: "https://github.com/example/repo/actions/runs/1"
    });
    assert.equal(report.success, true);
    assert.equal(report.title, "npm command");
    assert.ok(report.lines.includes("Revision: revision"));
    assert.ok(report.lines.some(line => line.startsWith("Workflow run: ")));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("missing or malformed npm report input produces a failed report", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "npm-report-fallback-"));
  try {
    const missing = await createCommandReport({ REPORT_TYPE: "npm", INPUT_REPORT_FILE: path.join(directory, "missing.json"), SHA: "revision" });
    assert.equal(missing.success, false);
    assert.equal(missing.title, "npm command");
    assert.ok(missing.lines.some(line => line.includes("input file is missing")));
    assert.ok(missing.lines.includes("Revision: revision"));
    assert.ok(missing.lines.some(line => line.includes("npm run (report unavailable)")));

    const malformedFile = path.join(directory, "malformed.json");
    await writeFile(malformedFile, JSON.stringify({ title: "bad", success: "yes", lines: [] }));
    const malformed = await createCommandReport({ REPORT_TYPE: "npm", INPUT_REPORT_FILE: malformedFile });
    assert.equal(malformed.success, false);
    assert.equal(malformed.title, "npm command");
    assert.ok(malformed.lines.some(line => line.includes("input does not match the report contract")));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("report action uses consistent type and report input names", () => {
  const action = source(".github/actions/create-report/action.yml");
  const implementation = source(".github/actions/create-report/index.mjs");
  assert.match(action, /report-type:/);
  assert.match(action, /input-report-file:/);
  assert.match(action, /prepare-outcome:/);
  assert.match(action, /report-file:/);
  assert.match(implementation, /REPORT_TYPE/);
  assert.match(implementation, /createCwCommandReport/);
});

test("command report separates operation success from diagnostics retention", async () => {
  const report = await createCwCommandReport({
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
    const applications = await createCwCommandReport({
      ...outcomes,
      COMMAND_TEXT: "cw apps list",
      RESULT_FILE: resultFile
    });
    assert.equal(applications.success, true);
    assert.equal(applications.resultError, null);

    await writeFile(resultFile, JSON.stringify({ operation: "test", status: "failure" }));
    const failedOperation = await createCwCommandReport({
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

test("the CLI diagnostics command verifies captured output without GitHub credentials", async () => {
  const outputRoot = path.join(root, ".output");
  await mkdir(outputRoot, { recursive: true });
  const id = randomUUID();
  const outputDirectory = await mkdtemp(path.join(outputRoot, "github-workflow-e2e-"));
  const resultFile = path.join(outputRoot, "github-workflow-e2e-result-" + id + ".json");
  const reportFile = path.join(outputRoot, "github-workflow-e2e-diagnostics-" + id + ".json");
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
    CW_RESULT_FILE: resultFile,
    CW_DIAGNOSTICS_REPORT: reportFile
  };
  const invoke = args => {
    const result = spawnSync(process.execPath, [cli, ...args], {
      cwd: root,
      env: environment,
      encoding: "utf8",
      timeout: 120000
    });
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, 0, [result.stdout, result.stderr].filter(Boolean).join("\n"));
    return result;
  };

  try {
    invoke(["command", "run", "--text", commandText]);
    const operationResult = JSON.parse(await readFile(resultFile, "utf8"));
    assert.equal(operationResult.contractsOnly, true);
    assert.ok(Array.isArray(operationResult.packages));
    invoke(["diagnostics", "verify", "--directory", outputDirectory, "--report", reportFile]);
    const diagnostics = JSON.parse(await readFile(reportFile, "utf8"));
    assert.ok(diagnostics.runCount > 0);
    const report = await createCwCommandReport({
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
    await rm(reportFile, { force: true });
  }
});

test("workflow and composite action inputs are declared and passed consistently", () => {
  const resolver = source(".github/actions/resolve-command/action.yml");
  assert.doesNotMatch(resolver, /command-type|COMMAND_TYPE/);
  assert.match(resolver, /Normalized command to execute/);
  for (const file of [".github/workflows/run-cw-command.yml", ".github/workflows/run-npm-command.yml"]) {
    const content = source(file);
    assert.match(content, /command:.*inputs\.command[\s\S]*event-name:.*inputs\.event-name/);
    assert.match(content, /token:.*secrets\.GITHUB_TOKEN[\s\S]*pr-number:/);
  }
  const reportAction = source(".github/actions/create-report/action.yml");
  assert.match(reportAction, /report-type:/);
  assert.match(reportAction, /input-report-file:/);
  assert.doesNotMatch(reportAction, /report-data-file:|^  type:/m);
  assert.doesNotMatch(source(".github/workflows/run-command.yml"), /npm-script:/);
});

test("report implementation names follow the same CW and npm command pattern", () => {
  const implementation = source(".github/actions/create-report/index.mjs");
  const cwReport = source(".github/actions/create-report/create-cw-command-report.mjs");
  const npmReport = source(".github/actions/create-report/create-npm-command-report.mjs");
  assert.match(implementation, /createCwCommandReport/);
  assert.match(implementation, /createNpmCommandReport/);
  assert.match(implementation, /createCommandReport/);
  assert.match(cwReport, /export async function createCwCommandReport/);
  assert.match(npmReport, /export async function createNpmCommandReport/);
  assert.doesNotMatch(implementation + cwReport + npmReport, /createNpmReport|createCommandReport\s*\(environment\).*createCw/);
});


test("publisher creates a failure report when command resolution fails before an artifact exists", () => {
  const publisher = source(".github/actions/publish-report/index.mjs");
  const action = source(".github/actions/publish-report/action.yml");
  assert.match(publisher, /error\?\.code !== "ENOENT"/);
  assert.match(publisher, /Execution stopped before a command report could be created/);
  assert.match(publisher, /if \(process\.env\.PR_NUMBER && process\.env\.SHA\)/);
  assert.match(action, /sha:\n    required: false/);
  assert.match(action, /command:/);
});

test("environment migration imports repository-scoped source secrets into the target Environment", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "cw-secret-scope-migration-"));
  const bin = path.join(directory, "bin");
  const state = path.join(directory, "target-secrets.txt");
  const envFile = path.join(directory, ".env.preview");
  const gh = path.join(bin, "gh");
  try {
    await mkdir(bin, { recursive: true });
    await writeFile(envFile, [
      "MIGRATE_VARS_SOURCE_REPO=quriospace/creator-workspace",
      "MIGRATE_VARS_TARGET_REPO=quriospace/creator-workspace-kit",
      "MIGRATE_VARS_GITHUB_ENVIRONMENT=Development",
      'CLOUDFLARE_API_TOKEN="line one',
      "line two",
      '"',
      ""
    ].join("\n"));
    await writeFile(gh, `#!/usr/bin/env bash
set -e
if [[ "$1 $2" == "auth status" || "$1 $2" == "repo view" ]]; then exit 0; fi
if [[ "$1 $2" == "variable list" ]]; then exit 0; fi
if [[ "$1 $2" == "secret list" ]]; then
  repo=""
  environment=""
  for ((i=1; i<=$#; i++)); do
    arg="\${!i}"
    next_index=$((i+1))
    next="\${!next_index}"
    [[ "$arg" == "-R" ]] && repo="$next"
    [[ "$arg" == "-e" ]] && environment="$next"
  done
  if [[ "$repo" == "quriospace/creator-workspace" && "$environment" == "Development" ]]; then exit 0; fi
  if [[ "$repo" == "quriospace/creator-workspace" && -z "$environment" ]]; then
    printf '%s\\n' CLOUDFLARE_API_TOKEN
    exit 0
  fi
  if [[ "$repo" == "quriospace/creator-workspace-kit" ]]; then
    [[ -f "$GH_MOCK_STATE" ]] && cat "$GH_MOCK_STATE"
    exit 0
  fi
fi
if [[ "$1 $2" == "secret set" ]]; then
  printf '%s\\n' "$3" >> "$GH_MOCK_STATE"
  cat > "$GH_MOCK_VALUE"
  exit 0
fi
echo "Unexpected gh invocation" >&2
exit 2
`);
    const chmod = spawnSync("chmod", ["+x", gh], { encoding: "utf8" });
    assert.equal(chmod.status, 0, chmod.stderr || chmod.stdout);
    const result = spawnSync("bash", [path.join(root, "tools/local/git/migrate-vars.sh")], {
      cwd: root,
      env: {
        PATH: bin + path.delimiter + (process.env.PATH || ""),
        ENV_FILE: envFile,
        GH_MOCK_STATE: state,
        GH_MOCK_VALUE: path.join(directory, "transferred-secret.bin")
      },
      encoding: "utf8",
      timeout: 30000
    });
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.match(result.stdout, /COPY SECRET: CLOUDFLARE_API_TOKEN/);
    assert.match(result.stdout, /VERIFIED SECRET: CLOUDFLARE_API_TOKEN exists in target environment/);
    assert.match(await readFile(state, "utf8"), /^CLOUDFLARE_API_TOKEN\n$/);
    assert.equal(await readFile(path.join(directory, "transferred-secret.bin"), "utf8"), "line one\nline two\n");
    assert.doesNotMatch(result.stdout, /line one|line two/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("environment migration verifies copied target names without exposing secret values", () => {
  const scriptPath = path.join(root, "tools/local/git/migrate-vars.sh");
  const script = source("tools/local/git/migrate-vars.sh");
  const syntax = spawnSync("bash", ["-n", scriptPath], { encoding: "utf8" });
  assert.equal(syntax.status, 0, syntax.stderr || syntax.stdout);
  assert.match(script, /gh secret list -R "\$TARGET_REPO" -e "\$GITHUB_ENVIRONMENT"/);
  assert.match(script, /gh variable list -R "\$TARGET_REPO" -e "\$GITHUB_ENVIRONMENT"/);
  assert.match(script, /VERIFIED SECRET:/);
  assert.match(script, /NOT VERIFIED SECRET:/);
  assert.match(script, /SECRETS_UNVERIFIED > 0/);
  assert.match(script, /Target verification checks names only/);
  assert.doesNotMatch(script, /echo ["']\$VALUE["']/);
  assert.match(script, /migrate-vars\.py/);
  assert.doesNotMatch(script, /VALUE=\$\(get_env_value/);
  const helper = source("tools/local/git/migrate-vars.py");
  assert.match(helper, /subprocess\.run\(command, input=value\.encode\("utf-8"\)/);
  assert.match(helper, /splitlines\(keepends=True\)/);
});
