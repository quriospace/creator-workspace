import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { createCommandReport } from "../.github/actions/create-report/index.mjs";
import { resolveNpmCommand } from "../.github/actions/resolve-command/npm.mjs";
import { runCwCommand } from "../.github/actions/run-command/cw.mjs";

const root = path.resolve(import.meta.dirname, "..");
const source = file => readFileSync(path.join(root, file), "utf8");
const workflow = () => source(".github/workflows/run-cw-command.yml");
const npmWorkflow = () => source(".github/workflows/run-npm-command.yml");
const entry = () => source(".github/workflows/run-command.yml");

test("shared resolution preserves authorization and exact-source checkout in both workflows", () => {
  const workflows = workflow() + npmWorkflow();
  const resolver = source(".github/actions/resolve-command/index.mjs");
  for (const pattern of [
    /OWNER.*MEMBER.*COLLABORATOR/s,
    /pullRequest\.head\.repo\?\.full_name/,
    /sha = pullRequest\.head\.sha/,
    /GITHUB_SHA/,
    /contents: read/,
    /pull-requests: read/,
    /actions\/checkout@v4/,
    /persist-credentials: false/
  ]) assert.match(workflows + resolver, pattern);
  assert.match(workflow(), /PREFERRED_RUNNER/);
  assert.match(workflow(), /Development/);
  assert.match(workflow(), /Production/);
  assert.match(workflow(), /concurrency:/);
  assert.match(workflow(), /permissions: \{\}/);
  assert.match(workflow(), /CLOUDFLARE_API_TOKEN: \$\{\{ secrets\.CLOUDFLARE_API_TOKEN/);
  assert.match(workflow(), /environment: \$\{\{ inputs\.event-name/);
  assert.match(npmWorkflow(), /permissions: \{\}/);
  assert.match(workflow(), /name: cw-source-/);
  assert.match(npmWorkflow(), /name: npm-source-/);
  assert.match(workflow(), /report-json:/);
  assert.match(npmWorkflow(), /report-json:/);
  assert.doesNotMatch(entry(), /actions\/download-artifact@v4/);
  assert.match(entry(), /report-json:/);
  assert.doesNotMatch(workflows, /name: (?:cw|npm)-output-/);
  assert.doesNotMatch(workflows, /Upload command output/);
  assert.doesNotMatch(npmWorkflow(), /environment:|CLOUDFLARE_|SUPABASE_|IDENTITY_COOKIE_SECRET|TURNSTILE_SECRET/);
  assert.match(entry(), /pull-requests: write/);
});

test("the privileged CW workflow rejects npm commands before checkout or credential release", () => {
  const sourceText = workflow();
  const guardIndex = sourceText.indexOf("name: Enforce CW-only command boundary");
  const checkoutIndex = sourceText.indexOf("name: Check out caller source");
  assert.notEqual(guardIndex, -1);
  assert.ok(guardIndex < checkoutIndex);
  assert.match(sourceText, /if: steps\.target\.outputs\['command-type'\] != 'cw'/);
  assert.match(sourceText, /The CW workflow accepts only cw commands/);
  assert.match(npmWorkflow(), /name: Run command through the shared runner/);
  assert.doesNotMatch(npmWorkflow(), /environment:|CLOUDFLARE_|SUPABASE_SERVICE_ROLE_KEY/);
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
    const missing = spawnSync("git", ["cat-file", "-e", requestedSha + "^{commit}"], { cwd: clone, encoding: "utf8" });
    assert.notEqual(missing.status, 0);
    git(["fetch", "--no-tags", "origin", requestedSha], clone);
    git(["checkout", "--detach", "FETCH_HEAD"], clone);
    assert.equal(git(["rev-parse", "HEAD"], clone), requestedSha);
    assert.equal(await readFile(path.join(clone, "revision.txt"), "utf8"), "feature\n");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("CW adapter validates its canonical envelope and removes stale results before execution", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "cw-adapter-contract-"));
  const resultFile = path.join(directory, "nested", "result.json");
  const command = "cw validate packages";
  const environment = { CW_RESULT_FILE: resultFile };
  const invoke = async ({ status = 0, envelope, raw, omitResult = false } = {}) => {
    await mkdir(path.dirname(resultFile), { recursive: true });
    await writeFile(resultFile, JSON.stringify({ stale: true }));
    let receivedOutputFile;
    const result = await runCwCommand({
      command, cwd: directory, cliPath: path.join(directory, "cw.mjs"),
      resultFile: "nested/result.json", environment,
      execute(_executable, _args, options) {
        receivedOutputFile = options.env.CW_RESULT_FILE;
        assert.equal(existsSync(receivedOutputFile), false);
        if (!omitResult) writeFileSync(receivedOutputFile, raw ?? JSON.stringify(envelope));
        return { status, signal: null, error: null };
      }
    });
    assert.equal(receivedOutputFile, resultFile);
    return result;
  };
  try {
    const valid = { schemaVersion: 1, command, status: "success", summary: ["completed"] };
    assert.equal((await invoke({ envelope: valid })).success, true);
    assert.equal((await invoke({ envelope: { ...valid, status: "failure" } })).success, false);
    assert.equal((await invoke({ envelope: valid, status: 1 })).success, false);
    assert.equal((await invoke({ envelope: { ...valid, command: "cw validate apps" } })).success, false);
    assert.equal((await invoke({ envelope: { ...valid, status: "passed" } })).success, false);
    assert.equal((await invoke({ envelope: { ...valid, summary: ["ok", 1] } })).success, false);
    assert.equal((await invoke({ raw: "not json" })).success, false);
    const missing = await invoke({ status: 1, omitResult: true });
    assert.equal(missing.success, false);
    assert.equal(missing.exitCode, 1);
    assert.match(missing.resultError, /ENOENT/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("GitHub reports structured command and validation failure details", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "command-failure-report-"));
  const resultFile = path.join(directory, "result.json");
  try {
    await writeFile(resultFile, JSON.stringify({
      schemaVersion: 1,
      command: "npm run validate",
      status: "failure",
      summary: ["npm run validate completed with status failure."],
      resultError: "Underlying command reported failure.",
      exitCode: 1,
      lifecycle: {
        steps: [{
          label: "Execute requested command",
          status: "failed",
          diagnostic: "Process exited with status 1.",
          failureTail: "validation process failed"
        }]
      },
      data: {
        results: [{
          status: "failed",
          ownerId: "@creator-workspace/platform-cli",
          checkId: "unit-tests",
          diagnostic: "Script exited with code 1"
        }]
      }
    }));
    const report = await createCommandReport({
      COMMAND_TEXT: "npm run validate",
      RESULT_FILE: resultFile,
      PREPARE_OUTCOME: "success",
      EXECUTE_OUTCOME: "failure"
    });
    assert.equal(report.success, false);
    assert.ok(report.lines.includes("Command diagnostic: Underlying command reported failure."));
    assert.ok(report.lines.includes("Subprocess exit: 1"));
    assert.ok(report.lines.includes("Failed step: Execute requested command — Process exited with status 1."));
    assert.ok(report.lines.includes("Failure output: validation process failed"));
    assert.ok(report.lines.includes("Failed check: @creator-workspace/platform-cli / unit-tests — Script exited with code 1"));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("GitHub report output is bounded when failure diagnostics and summaries are large", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "bounded-command-report-"));
  const resultFile = path.join(directory, "result.json");
  try {
    await writeFile(resultFile, JSON.stringify({
      schemaVersion: 1,
      command: "npm run validate",
      status: "failure",
      summary: Array.from({ length: 500 }, (_, index) => "summary " + index + " " + "s".repeat(4000)),
      lifecycle: {
        steps: Array.from({ length: 500 }, (_, index) => ({
          label: "step " + index,
          status: "failed",
          diagnostic: "diagnostic " + "d".repeat(4000),
          failureTail: "failure output " + "o".repeat(8000)
        }))
      }
    }));
    const report = await createCommandReport({
      COMMAND_TEXT: "npm run validate",
      RESULT_FILE: resultFile,
      PREPARE_OUTCOME: "success",
      EXECUTE_OUTCOME: "failure"
    });
    assert.ok(Buffer.byteLength(JSON.stringify(report)) <= 32 * 1024);
    assert.equal(report.success, false);
    assert.ok(report.lines.some(line => line.includes("additional report line(s) omitted")));
    assert.ok(report.lines.some(line => line.includes("Command result: failure")));
    assert.ok(report.lines.some(line => line.startsWith("Failure output:")));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("GitHub renders the same command-owned summary for CW and npm", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "canonical-command-report-"));
  const resultFile = path.join(directory, "result.json");
  try {
    for (const command of ["cw validate packages", "npm run validate"]) {
      await writeFile(resultFile, JSON.stringify({
        schemaVersion: 1,
        command,
        status: "success",
        summary: ["23 checks passed.", "Deployment URL: https://demo.workers.dev/"],
        data: { arbitrary: { value: true } }
      }));
      const report = await createCommandReport({
        COMMAND_TEXT: command,
        SHA: "revision",
        RESULT_FILE: resultFile,
        PREPARE_OUTCOME: "success",
        EXECUTE_OUTCOME: "success",
        WORKFLOW_RUN_URL: "https://github.com/example/repo/actions/runs/1"
      });
      assert.equal(report.success, true);
      assert.ok(report.lines.includes("23 checks passed."));
      assert.ok(report.lines.includes("Deployment URL: https://demo.workers.dev/"));
      assert.equal(report.lines.some(line => line.includes("Validation scope:")), false);
      assert.equal(report.lines.some(line => line.includes("Complete command output:")), false);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("generic reports reject malformed results and fail closed when execution output is absent", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "invalid-command-report-"));
  const resultFile = path.join(directory, "result.json");
  const environment = {
    COMMAND_TEXT: "npm run validate",
    RESULT_FILE: resultFile,
    PREPARE_OUTCOME: "success",
    EXECUTE_OUTCOME: "success"
  };
  try {
    const invalid = [
      null,
      [],
      {},
      { schemaVersion: 1, command: "npm run validate", status: "passed", summary: [] },
      { schemaVersion: 1, command: "different command", status: "success", summary: [] },
      { schemaVersion: 1, command: "npm run validate", status: "success", summary: ["ok", 4] }
    ];
    for (const value of invalid) {
      await writeFile(resultFile, JSON.stringify(value));
      const report = await createCommandReport(environment);
      assert.equal(report.success, false);
      assert.ok(report.lines.some(line => line.startsWith("Structured result: ")));
    }
    const executionFailure = await createCommandReport({
      ...environment, EXECUTE_OUTCOME: "failure", RESULT_FILE: resultFile + ".missing"
    });
    assert.equal(executionFailure.success, false);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("the CLI diagnostics command verifies captured output without GitHub credentials", async () => {
  const workspaceRoot = await mkdtemp(path.join(os.tmpdir(), "cw-workflow-e2e-"));
  const outputRoot = path.join(workspaceRoot, ".output");
  const id = randomUUID();
  const outputDirectory = path.join(outputRoot, "run-output-" + id);
  const resultFile = path.join(outputRoot, "github-workflow-e2e-result-" + id + ".json");
  const reportFile = path.join(outputRoot, "github-workflow-e2e-diagnostics-" + id + ".json");
  const packageRoot = path.join(workspaceRoot, "packages", "with-test");
  const cli = path.join(root, "packages/platform/cli/bin/cw.mjs");
  const commandText = "cw validate packages --package @fixture/with-test --output-dir " +
    path.relative(workspaceRoot, outputDirectory).split(path.sep).join("/");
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
    CW_DIAGNOSTICS_REPORT: reportFile,
    CW_OUTPUT_DIR: outputDirectory
  };
  const invoke = (args, env = environment) => {
    const result = spawnSync(process.execPath, [cli, ...args], {
      cwd: workspaceRoot, env, encoding: "utf8", timeout: 120000
    });
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, 0, [result.stdout, result.stderr].filter(Boolean).join("\n"));
    return result;
  };
  try {
    await mkdir(packageRoot, { recursive: true });
    await writeFile(path.join(workspaceRoot, "package.json"), JSON.stringify({
      name: "workflow-e2e-workspace",
      version: "1.0.0",
      creatorWorkspace: {
        contractVersion: 1,
        workspaces: [],
        applications: { roots: [] }
      }
    }));
    await writeFile(path.join(packageRoot, "package.json"), JSON.stringify({
      name: "@fixture/with-test",
      version: "1.0.0",
      scripts: { test: "node -e \"process.stdout.write('fixture package passed\\\\n')\"" }
    }));
    await mkdir(outputRoot, { recursive: true });
    invoke(["command", "run", "--text", commandText]);
    const operationResult = JSON.parse(await readFile(resultFile, "utf8"));
    assert.equal(operationResult.schemaVersion, 1);
    assert.equal(operationResult.command, commandText);
    assert.equal(operationResult.data.scope, "packages");
    assert.deepEqual(operationResult.data.selected, ["@fixture/with-test"]);
    assert.deepEqual(operationResult.data.inventory.packages.map(item => item.id), ["@fixture/with-test"]);
    assert.equal(operationResult.data.results[0].status, "passed");
    const diagnosticsEnvironment = { ...environment };
    delete diagnosticsEnvironment.CW_RESULT_FILE;
    invoke(["diagnostics", "verify", "--directory", outputDirectory, "--report", reportFile], diagnosticsEnvironment);
    const diagnostics = JSON.parse(await readFile(reportFile, "utf8"));
    assert.ok(diagnostics.runCount > 0);
    const report = await createCommandReport({
      COMMAND_TEXT: commandText, SHA: "workflow-e2e-test",
      RESULT_FILE: resultFile, PREPARE_OUTCOME: "success",
      EXECUTE_OUTCOME: "success", DIAGNOSTICS_OUTCOME: "success"
    });
    assert.equal(report.success, true, report.lines.join("\n"));
    assert.ok(report.lines.some(line => line.includes("Validation: ")));
  } finally {
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

test("publisher creates a failure report when command resolution fails before an artifact exists", () => {
  const publisher = source(".github/actions/publish-report/index.mjs");
  assert.match(publisher, /Execution stopped before a command report could be created/);
  assert.match(publisher, /issues\/.*\/comments/);
  assert.match(publisher, /GITHUB_STEP_SUMMARY/);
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
    printf '%s\n' CLOUDFLARE_API_TOKEN
    exit 0
  fi
  if [[ "$repo" == "quriospace/creator-workspace-kit" ]]; then
    [[ -f "$GH_MOCK_STATE" ]] && cat "$GH_MOCK_STATE"
    exit 0
  fi
fi
if [[ "$1 $2" == "secret set" ]]; then
  printf '%s\n' "$3" >> "$GH_MOCK_STATE"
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

test("CW and npm adapters use parallel family names and flat action layouts", async () => {
  const { readdir } = await import("node:fs/promises");
  assert.deepEqual((await readdir(path.join(root, ".github/actions/resolve-command"))).sort(), ["action.yml", "cw.mjs", "index.mjs", "npm.mjs"]);
  assert.deepEqual((await readdir(path.join(root, ".github/actions/run-command"))).sort(), ["action.yml", "cw.mjs", "index.mjs", "npm.mjs"]);
  assert.deepEqual(resolveNpmCommand("npm run validate"), { commandType: "npm", command: "validate" });
  assert.match(npmWorkflow(), /command-type: npm/);
  assert.doesNotMatch(workflow() + npmWorkflow(), /Transfer command report|Download .*command report/);
  assert.doesNotMatch(workflow() + npmWorkflow() + entry(), /npm-script/);
});
