import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { createCommandReport } from "../.github/actions/create-report/index.mjs";
import { runCommand } from "../.github/actions/run-command/index.mjs";

const root = path.resolve(import.meta.dirname, "..");
const source = file => readFileSync(path.join(root, file), "utf8");
const workflow = () => source(".github/workflows/run-cw-command.yml");
const npmWorkflow = () => source(".github/workflows/run-npm-command.yml");
const entry = () => source(".github/workflows/run-command.yml");

test("the trigger routes to two independent reusable workflows", () => {
  const files = ["run-command.yml", "run-cw-command.yml", "run-npm-command.yml"];
  assert.deepEqual(
    readdirSync(path.join(root, ".github/workflows")).filter(file => /\.ya?ml$/.test(file)).sort(),
    files
  );
  const command = entry();
  assert.match(command, /issue_comment:/);
  assert.match(command, /workflow_dispatch:/);
  assert.match(command, /run-cw-command\.yml@main/);
  assert.match(command, /run-npm-command\.yml@main/);
  for (const reusable of [workflow(), npmWorkflow()]) {
    assert.match(reusable, /  resolve:/);
    assert.match(reusable, /  execute:/);
    assert.doesNotMatch(reusable, /run-command\.yml@main/);
    for (const action of ["resolve-command", "prepare-workspaces", "run-command", "create-report"]) {
      assert.match(reusable, new RegExp("\\.github/actions/" + action + "@main"));
    }
  }
  assert.match(workflow(), /environment: \$\{\{ inputs\.event-name/);
  assert.match(workflow(), /CLOUDFLARE_API_TOKEN: \$\{\{ secrets\.CLOUDFLARE_API_TOKEN/);
  assert.match(npmWorkflow(), /permissions: \{\}/);
  assert.doesNotMatch(npmWorkflow(), /environment:|CLOUDFLARE_|SUPABASE_|IDENTITY_COOKIE_SECRET|TURNSTILE_SECRET/);
});

test("both command families execute through one safe command adapter", async () => {
  const action = source(".github/actions/run-command/index.mjs");
  assert.match(action, /commandType === "cw"/);
  assert.match(action, /commandType !== "npm"/);
  assert.match(action, /execute\("npm", \["run", command\]/);
  assert.match(action, /Object\.hasOwn\(manifest\.scripts, command\)/);
  assert.doesNotMatch(action, /shell:\s*true|eval\(|exec\(/);
  const actionManifest = source(".github/actions/run-command/action.yml");
  for (const field of ["command-type:", "command:", "working-directory:", "result-file:", "prepare-outcome:", "execute-outcome:", "diagnostics-outcome:"]) {
    assert.ok(actionManifest.includes(field), field);
  }

  const directory = await mkdtemp(path.join(os.tmpdir(), "cw-shared-runner-"));
  const manifest = { scripts: { validate: "node scripts/validate.mjs" } };
  const output = path.join(directory, "github-output");
  await writeFile(path.join(directory, "package.json"), JSON.stringify(manifest));
  try {
    let invocation;
    const result = await runCommand({
      commandType: "npm",
      command: "validate",
      cwd: directory,
      resultFile: path.join(directory, "result.json"),
      environment: { GITHUB_OUTPUT: output, CI: "false" },
      execute(command, args, options) {
        invocation = { command, args, options };
        return { status: 0, signal: null };
      }
    });
    assert.equal(result.success, true);
    assert.equal(invocation.command, "npm");
    assert.deepEqual(invocation.args, ["run", "validate"]);
    assert.equal(invocation.options.shell, undefined);
    assert.equal(invocation.options.env.CI, "true");
    assert.match(await readFile(output, "utf8"), /prepare-outcome=success/);
    assert.match(await readFile(output, "utf8"), /execute-outcome=success/);
    assert.equal(JSON.parse(await readFile(path.join(directory, "result.json"), "utf8")).status, "success");
    await assert.rejects(runCommand({
      commandType: "npm", command: "unknown", cwd: directory,
      resultFile: path.join(directory, "missing.json"),
      execute() { throw new Error("must not execute"); }
    }), /does not declare npm command/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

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
  assert.match(npmWorkflow(), /runs-on: ubuntu-latest/);
  assert.doesNotMatch(npmWorkflow(), /environment:/);
  assert.match(source(".github/actions/resolve-command/action.yml"), /command-type:/);
});

test("shared composite actions are integrated without moving workflow orchestration", () => {
  const workflows = workflow() + npmWorkflow();
  for (const action of ["resolve-command", "prepare-workspaces", "run-command", "create-report"]) {
    assert.match(workflows, new RegExp("\\.github/actions/" + action + "@main"));
    assert.ok(source(".github/actions/" + action + "/action.yml").includes("using: composite"));
    assert.ok(source(".github/actions/" + action + "/index.mjs").length > 0);
  }
  const router = entry();
  assert.match(router, /pull-requests: write/);
  assert.match(router, /actions\/download-artifact@v4/);
  assert.match(router, /publish-report@main/);
  for (const reusable of [workflow(), npmWorkflow()]) {
    assert.match(reusable, /actions\/upload-artifact@v4/);
    assert.match(reusable, /retention-days: 14/);
    assert.match(reusable, /output-artifact-url:/);
  }
  const preparation = source(".github/actions/prepare-workspaces/index.mjs");
  assert.match(preparation, /"workspaces", "prepare"/);
  assert.doesNotMatch(preparation, /workspaces", "plan|checkoutWorkspace|CW_TRUSTED_WORKSPACE_ROOTS/);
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

test("CW and npm keep independent workflow execution paths over the shared runner", () => {
  assert.match(workflow(), /command-type: cw/);
  assert.ok(workflow().includes("command: ${{ needs.resolve.outputs.command }}"));
  assert.ok(source(".github/actions/run-command/index.mjs").includes('"command", "run", "--text", command'));
  assert.doesNotMatch(workflow(), /root-tests|ROOT_TEST_OUTCOME|npm test/);
  assert.match(npmWorkflow(), /command-type: npm/);
  assert.match(npmWorkflow(), /actions\/run-command@main/);
  assert.match(npmWorkflow(), /command: npm run \$\{\{ needs\.resolve\.outputs\.command \}\}/);
  assert.doesNotMatch(npmWorkflow(), /environment:|CLOUDFLARE_|SUPABASE_|IDENTITY_COOKIE_SECRET|TURNSTILE_SECRET/);
});

test("each retained workflow uploads its output and family report artifacts", () => {
  assert.match(workflow(), /name: cw-output-/);
  assert.match(workflow(), /name: cw-report-/);
  assert.match(npmWorkflow(), /name: npm-output-/);
  assert.match(npmWorkflow(), /name: npm-report-/);
  assert.match(workflow(), /include-hidden-files: true/);
  assert.match(npmWorkflow(), /include-hidden-files: true/);
  assert.match(workflow(), /retention-days: 14/);
  assert.match(npmWorkflow(), /retention-days: 14/);
  assert.match(source(".github/actions/create-report/create-command-report.mjs"), /Complete command output/);
});

test("one report contract describes both commands and links detailed validation output", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "canonical-command-report-"));
  const resultFile = path.join(directory, "result.json");
  try {
    await writeFile(resultFile, JSON.stringify({
      scope: "packages",
      phase: "pre",
      status: "success",
      counts: { passed: 3, failed: 0, blocked: 0, skipped: 0 },
      results: [],
      inventory: {
        workspaces: { discovered: [{ id: "workspace" }], selected: [{ id: "workspace" }] },
        packages: {
          discovered: [{ id: "a" }, { id: "b" }],
          selected: [{ id: "a" }]
        },
        applications: { discovered: [], selected: [] },
        checks: { planned: [{ id: "check" }], executed: [{ id: "check" }] }
      }
    }));
    const report = await createCommandReport({
      COMMAND_TYPE: "cw",
      COMMAND_TEXT: "cw validate packages",
      SHA: "revision",
      RESULT_FILE: resultFile,
      PREPARE_OUTCOME: "success",
      EXECUTE_OUTCOME: "success",
      DIAGNOSTICS_OUTCOME: "success",
      UPLOAD_OUTCOME: "success",
      OUTPUT_ARTIFACT_URL: "https://github.com/example/repo/actions/runs/1/artifacts/2"
    });
    assert.equal(report.success, true);
    assert.ok(report.lines.some(line => line.includes("2 packages")));
    assert.ok(report.lines.some(line => line.includes("Selected targets: 1 packages")));
    assert.equal(report.lines.some(line => /eligible|excluded/i.test(line)), false);
    assert.ok(report.lines.some(line => line.includes("Complete command output: https://")));
    const retentionFailure = await createCommandReport({
      COMMAND_TYPE: "cw", COMMAND_TEXT: "cw validate packages",
      RESULT_FILE: resultFile, PREPARE_OUTCOME: "success",
      EXECUTE_OUTCOME: "success", DIAGNOSTICS_OUTCOME: "failure", UPLOAD_OUTCOME: "failure"
    });
    assert.equal(retentionFailure.success, true);
    assert.equal(retentionFailure.diagnostics.verified, false);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("npm command reports use the same structured result contract", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "canonical-npm-report-"));
  const resultFile = path.join(directory, "result.json");
  try {
    await writeFile(resultFile, JSON.stringify({ command: "npm run validate", status: "success" }));
    const success = await createCommandReport({
      COMMAND_TYPE: "npm", COMMAND_TEXT: "npm run validate",
      RESULT_FILE: resultFile, PREPARE_OUTCOME: "success",
      EXECUTE_OUTCOME: "success", UPLOAD_OUTCOME: "success",
      OUTPUT_ARTIFACT_URL: "https://github.com/example/repo/actions/runs/1/artifacts/3"
    });
    assert.equal(success.success, true);
    await writeFile(resultFile, JSON.stringify({ command: "npm run validate", status: "failure" }));
    const failure = await createCommandReport({
      COMMAND_TYPE: "npm", COMMAND_TEXT: "npm run validate",
      RESULT_FILE: resultFile, PREPARE_OUTCOME: "success", EXECUTE_OUTCOME: "failure"
    });
    assert.equal(failure.success, false);
    const missing = await createCommandReport({
      COMMAND_TYPE: "npm", COMMAND_TEXT: "npm run validate",
      RESULT_FILE: resultFile + ".missing", PREPARE_OUTCOME: "success", EXECUTE_OUTCOME: "success"
    });
    assert.equal(missing.success, false);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});


test("common reports reject malformed structured results and unexpected statuses", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "invalid-command-report-"));
  const resultFile = path.join(directory, "result.json");
  const environment = {
    COMMAND_TYPE: "npm",
    COMMAND_TEXT: "npm run validate",
    RESULT_FILE: resultFile,
    PREPARE_OUTCOME: "success",
    EXECUTE_OUTCOME: "success"
  };
  try {
    for (const value of [null, [], "success", 7, {}, { command: "npm run validate" },
      { command: "npm run validate", status: "passed" },
      { command: "npm run validate", status: "unknown" }]) {
      await writeFile(resultFile, JSON.stringify(value));
      const report = await createCommandReport(environment);
      assert.equal(report.success, false, JSON.stringify(value));
      assert.match(report.resultError, /JSON object|does not match|status must be success or failure/);
    }

    await writeFile(resultFile, "{ malformed JSON");
    const malformedJson = await createCommandReport(environment);
    assert.equal(malformedJson.success, false);
    assert.match(malformedJson.resultError, /not valid JSON/);

    await writeFile(resultFile, JSON.stringify({
      command: "npm run validate", status: "success"
    }));
    assert.equal((await createCommandReport(environment)).success, true);

    for (const status of ["passed", "complete", "unknown", null]) {
      await writeFile(resultFile, JSON.stringify({
        command: "npm run validate", status
      }));
      assert.equal((await createCommandReport(environment)).success, false);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("common reports validate CW validation plans separately from execution results", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "validation-plan-report-"));
  const resultFile = path.join(directory, "result.json");
  const environment = {
    COMMAND_TYPE: "cw",
    COMMAND_TEXT: "cw validate plan",
    RESULT_FILE: resultFile,
    PREPARE_OUTCOME: "success",
    EXECUTE_OUTCOME: "success",
    DIAGNOSTICS_OUTCOME: "success"
  };
  try {
    await writeFile(resultFile, JSON.stringify({
      scope: "workspaces",
      phase: "pre",
      workspaces: [],
      checks: [],
      inventory: { checks: { planned: [] } }
    }));
    assert.equal((await createCommandReport(environment)).success, true);

    for (const value of [null, [], {}, {
      scope: "workspaces", phase: "pre", workspaces: [], checks: [],
      inventory: { checks: { planned: "not-an-array" } }
    }, {
      scope: "workspaces", phase: "pre", status: "complete",
      workspaces: [], checks: [], inventory: { checks: { planned: [] } }
    }]) {
      await writeFile(resultFile, JSON.stringify(value));
      const report = await createCommandReport(environment);
      assert.equal(report.success, false);
      assert.ok(report.resultError);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("common reports reject CW validation execution results outside their contract", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "invalid-validation-report-"));
  const resultFile = path.join(directory, "result.json");
  const environment = {
    COMMAND_TYPE: "cw",
    COMMAND_TEXT: "cw validate packages",
    RESULT_FILE: resultFile,
    PREPARE_OUTCOME: "success",
    EXECUTE_OUTCOME: "success",
    DIAGNOSTICS_OUTCOME: "success"
  };
  try {
    for (const value of [
      { scope: "packages", phase: "pre", status: "complete", counts: {}, results: [], inventory: { checks: { planned: [], executed: [] } } },
      { scope: "packages", phase: "pre", status: "success", counts: { passed: -1, failed: 0, blocked: 0, skipped: 0 }, results: [], inventory: { checks: { planned: [], executed: [] } } },
      { scope: "packages", phase: "pre", status: "success", counts: { passed: 0, failed: 0, blocked: 0, skipped: 0 }, results: {}, inventory: { checks: { planned: [], executed: [] } } }
    ]) {
      await writeFile(resultFile, JSON.stringify(value));
      assert.equal((await createCommandReport(environment)).success, false);
    }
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
  const commandText = "cw validate packages --output-dir " +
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
    CW_DIAGNOSTICS_REPORT: reportFile,
    CW_OUTPUT_DIR: outputDirectory
  };
  const invoke = (args, env = environment) => {
    const result = spawnSync(process.execPath, [cli, ...args], {
      cwd: root, env, encoding: "utf8", timeout: 120000
    });
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, 0, [result.stdout, result.stderr].filter(Boolean).join("\n"));
    return result;
  };
  try {
    invoke(["command", "run", "--text", commandText]);
    const operationResult = JSON.parse(await readFile(resultFile, "utf8"));
    assert.equal(operationResult.scope, "packages");
    assert.ok(operationResult.inventory.packages.discovered.length > 0);
    const diagnosticsEnvironment = { ...environment };
    delete diagnosticsEnvironment.CW_RESULT_FILE;
    invoke(["diagnostics", "verify", "--directory", outputDirectory, "--report", reportFile], diagnosticsEnvironment);
    const diagnostics = JSON.parse(await readFile(reportFile, "utf8"));
    assert.ok(diagnostics.runCount > 0);
    const report = await createCommandReport({
      COMMAND_TYPE: "cw", COMMAND_TEXT: commandText, SHA: "workflow-e2e-test",
      RESULT_FILE: resultFile, PREPARE_OUTCOME: "success",
      EXECUTE_OUTCOME: "success", DIAGNOSTICS_OUTCOME: "success", UPLOAD_OUTCOME: "success"
    });
    assert.equal(report.success, true, report.resultError || report.lines.join("\n"));
    assert.equal(report.diagnostics.verified, true);
  } finally {
    await rm(outputDirectory, { recursive: true, force: true });
    await rm(resultFile, { force: true });
    await rm(reportFile, { force: true });
  }
});

test("both workflows call the shared report action with the canonical result contract", () => {
  for (const reusable of [workflow(), npmWorkflow()]) {
    assert.match(reusable, /create-report@main/);
    assert.match(reusable, /command-type: (cw|npm)/);
    assert.match(reusable, /result-file:/);
    assert.match(reusable, /output-artifact-url:/);
    assert.doesNotMatch(reusable, /report-type:|input-report-file:/);
  }
  assert.match(source(".github/actions/create-report/action.yml"), /command-type:/);
  assert.match(source(".github/actions/resolve-command/action.yml"), /command-type:/);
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
