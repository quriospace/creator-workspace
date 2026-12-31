import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { parseArguments } from "../src/cli.mjs";
import { runCli } from "../src/main.mjs";
import { outputOperationSummary, outputValidationSummary } from "../src/runtime.mjs";
import { resolveArtifactDirectory } from "../src/commands/operations.mjs";

test("thin executable delegates to an importable CLI entrypoint", () => {
  assert.equal(typeof runCli, "function");
});

test("diagnostics verification is available as a platform CLI command", () => {
  assert.deepEqual(parseArguments(["diagnostics", "verify", "--directory", ".output", "--report", "/tmp/report.json"]), {
    command: "diagnostics", mode: "verify", options: { directory: ".output", report: "/tmp/report.json" }
  });
  assert.throws(() => parseArguments(["diagnostics", "inspect"]), /Diagnostics command must be verify/);
});

test("workspace preparation is a platform CLI command and planning is not exposed as an adapter API", () => {
  assert.deepEqual(parseArguments(["workspaces", "prepare"]), {
    command: "workspaces", mode: "prepare", options: {}
  });
  assert.throws(() => parseArguments(["workspaces", "plan", "--json"]), /Workspace command must be prepare/);
});

test("application resolution writes GitHub outputs through the command module", async () => {
  const workspaceRoot = path.resolve(process.cwd(), "../../..");
  const directory = await mkdtemp(path.join(tmpdir(), "cw-cli-test-"));
  const outputFile = path.join(directory, "github-output");
  const previous = process.env.GITHUB_OUTPUT;
  try {
    process.env.GITHUB_OUTPUT = outputFile;
    await runCli(["apps", "resolve", "--app", "idea-garden"], { cwd: workspaceRoot });
    const output = await readFile(outputFile, "utf8");
    assert.match(output, /app_id=idea-garden/);
    assert.match(output, /app_path=packages\/apps\/idea-garden/);
  } finally {
    if (previous === undefined) delete process.env.GITHUB_OUTPUT;
    else process.env.GITHUB_OUTPUT = previous;
    await rm(directory, { recursive: true, force: true });
  }
});

test("command preparation discovers and resolves applications across registered workspaces", async () => {
  const primary = await mkdtemp(path.join(tmpdir(), "cw-cli-primary-"));
  const shared = await mkdtemp(path.join(tmpdir(), "cw-cli-shared-"));
  const originalWrite = process.stdout.write;
  let printed = "";
  async function createApp(root, id) {
    const directory = path.join(root, "apps", id);
    await mkdir(path.join(directory, "tests"), { recursive: true });
    await mkdir(path.join(directory, "dist"), { recursive: true });
    const manifest = {
      name: "@example/" + id,
      version: "1.0.0",
      dependencies: { "@example/deployment": "1.0.0" },
      creatorWorkspaceApp: {
        contractVersion: 2,
        id,
        artifact: { directory: "dist", entry: "index.html" },
        build: { command: "node", args: ["-e", "process.exit(0)"] },
        tests: { local: [], live: { preview: "./tests/live.mjs", production: "./tests/live.mjs" } },
        deployment: {
          provider: "@example/deployment",
          profiles: {
            preview: { configFile: "./wrangler.preview.jsonc" },
            production: { configFile: "./wrangler.jsonc" }
          }
        }
      }
    };
    await writeFile(path.join(directory, "package.json"), JSON.stringify(manifest));
    await writeFile(path.join(directory, "tests/live.mjs"), "export function runLiveTests() { return { verified: true }; }");
    await writeFile(path.join(directory, "wrangler.preview.jsonc"), "{}");
    await writeFile(path.join(directory, "wrangler.jsonc"), "{}");
    await writeFile(path.join(directory, "dist/index.html"), "ok");
  }
  try {
    await createApp(primary, "local-app");
    await createApp(shared, "shared-app");
    await writeFile(path.join(primary, "package.json"), JSON.stringify({ name: "primary-workspace", version: "1.0.0", creatorWorkspace: { contractVersion: 1, workspaces: [path.relative(primary, shared)] } }));
    process.stdout.write = value => { printed += String(value); return true; };
    await runCli(["command", "prepare", "--text", "cw build --all"], {
      cwd: primary,
      environment: {}
    });
    const result = JSON.parse(printed);
    assert.deepEqual(result.applications.map(item => item.id), ["local-app", "shared-app"]);
    assert.equal(result.applications.find(item => item.id === "local-app").workspace, ".");
    assert.equal(result.applications.find(item => item.id === "shared-app").workspace, path.relative(primary, shared));
    printed = "";
    await runCli(["command", "prepare", "--text", "cw build --app shared-app"], {
      cwd: primary,
      environment: {}
    });
    assert.deepEqual(JSON.parse(printed).applications.map(item => item.id), ["shared-app"]);
  } finally {
    process.stdout.write = originalWrite;
    await rm(primary, { recursive: true, force: true });
    await rm(shared, { recursive: true, force: true });
  }
});

test("prints concise operation summaries while preserving JSON output on request", () => {
  const original = process.stdout.write;
  let printed = "";
  process.stdout.write = value => { printed += String(value); return true; };
  try {
    outputOperationSummary({
      operation: "deploy",
      status: "success",
      application: { id: "idea-garden", name: "Idea Garden" },
      profile: "preview",
      data: { deployment: { dryRun: true, uploaded: false } }
    });
  } finally { process.stdout.write = original; }
  assert.match(printed, /DRY RUN deploy: Idea Garden \(preview\) — success/);
  assert.match(printed, /No Worker upload or secret writes were performed/);
  assert.doesNotMatch(printed, /"data"|\{/);
});

test("prints concise package validation summaries without exposing package manifests", () => {
  const original = process.stdout.write;
  let printed = "";
  const result = {
    packageCount: 1,
    packages: [{ id: "@creator-workspace/example", path: "packages/example", manifest: { scripts: { test: "echo test" } } }]
  };
  process.stdout.write = value => { printed += String(value); return true; };
  try {
    outputValidationSummary(result, false);
    assert.match(printed, /Package validation passed: 1 package\./);
    assert.doesNotMatch(printed, /manifest|scripts|\{/);

    printed = "";
    outputValidationSummary(result, true);
    const json = JSON.parse(printed);
    assert.equal(json.packageCount, 1);
    assert.deepEqual(json.packages, [{ id: "@creator-workspace/example", path: "packages/example" }]);
    assert.equal(json.packages[0].manifest, undefined);
  } finally {
    process.stdout.write = original;
  }
});

test("parses standalone operation commands", () => {
  assert.deepEqual(parseArguments(["deploy", "--profile", "preview", "--artifact", "dist", "--dry-run"]), {
    command: "deploy", mode: undefined, options: { profile: "preview", artifact: "dist", "dry-run": true }
  });
  assert.equal(parseArguments(["migrate", "plan"]).mode, "plan");
  assert.throws(() => parseArguments(["migrate", "plan", "--profile", "preview"]), /Unsupported option/);
});

test("parses application registry commands and workspace selectors", () => {
  assert.equal(parseArguments(["apps", "list", "--json"]).mode, "list");
  assert.equal(parseArguments(["apps", "list", "--output-dir", ".output"]).options["output-dir"], ".output");
  assert.deepEqual(parseArguments(["apps", "resolve", "--app", "idea-garden", "--require-migrations"]), {
    command: "apps", mode: "resolve", options: { app: "idea-garden", "require-migrations": true }
  });
  assert.equal(parseArguments(["build", "--all"]).options.all, true);
  assert.equal(parseArguments(["test", "--app", "idea-garden", "--env-file", ".env.preview"]).options["env-file"], ".env.preview");
});

test("parses declared package validation groups through the public CLI", () => {
  assert.deepEqual(parseArguments(["validate", "packages", "--group", "browser"]), {
    command: "validate", mode: "packages", options: { group: "browser" }
  });
  assert.deepEqual(parseArguments(["validate", "packages", "--group", "audit"]), { command: "validate", mode: "packages", options: { group: "audit" } });
  assert.deepEqual(parseArguments(["validate", "packages"]), { command: "validate", mode: "packages", options: {} });
  assert.deepEqual(parseArguments(["validate", "packages", "--package", "@creator-workspace/example"]), {
    command: "validate", mode: "packages", options: { package: "@creator-workspace/example" }
  });
  assert.deepEqual(parseArguments(["validate", "packages", "--contracts-only"]), {
    command: "validate", mode: "packages", options: { "contracts-only": true }
  });
  assert.equal(parseArguments(["validate", "packages", "--env-file", ".env.preview"]).options["env-file"], ".env.preview");
  assert.throws(() => parseArguments(["validate", "packages", "--scope", "changed"]), /Unsupported option/);
  assert.throws(() => parseArguments(["validate", "packages", "--all-packages", "true"]), /Unsupported option/);
  assert.throws(() => parseArguments(["validate","packages","--skip-dependents","--skip-dependents"]), /may be specified only once/);
});

test("parses named workflow commands and security-separated stages", () => {
  assert.deepEqual(parseArguments(["workflow", "deploy", "--stage", "prepare", "--profile", "preview", "--app", "idea-garden", "--dry-run"]), {
    command: "workflow", mode: "deploy", options: { stage: "prepare", profile: "preview", app: "idea-garden", "dry-run": true }
  });
  assert.equal(parseArguments(["workflow", "migrate", "apply", "--app", "idea-garden"]).mode, "migrate:apply");
});

test("rejects an explicit profile that conflicts with the selected execution environment", async () => {
  const previous = process.exitCode;
  try {
    await runCli(["command", "prepare", "--text", "cw deploy --app idea-garden --profile production"], {
      cwd: path.resolve(process.cwd(), "../../.."),
      environment: { CW_EXECUTION_PROFILE: "preview" }
    });
    assert.equal(process.exitCode, 1);
  } finally {
    process.exitCode = previous;
  }
});

test("rejects unsupported selectors, flags and missing values", () => {
  assert.throws(() => parseArguments(["deploy", "--profile"]), /requires a value/);
  assert.throws(() => parseArguments(["deploy", "--all"]), /Unsupported option/);
  assert.throws(() => parseArguments(["build", "--all", "--app", "one"]), /either --all or --app/);
  assert.throws(() => parseArguments(["workflow", "deploy", "--unknown", "x"]), /Unsupported option/);
});

test("package validation loads CW_OUTPUT_DIR from its environment file and records validation events", async () => {
  const workspaceRoot = path.resolve(process.cwd(), "../../..");
  const outputRoot = await mkdtemp(path.join(workspaceRoot, ".cw-validation-output-"));
  try {
    const environmentFile = path.join(outputRoot, ".env");
    const captureDirectory = path.join(path.relative(workspaceRoot, outputRoot), "capture");
    await writeFile(environmentFile, "CW_OUTPUT_DIR=" + captureDirectory + "\n");
    await runCli([
      "validate",
      "packages",
      "--contracts-only",
      "--env-file",
      path.relative(workspaceRoot, environmentFile)
    ], { cwd: workspaceRoot, environment: {} });
    const runs = await readdir(path.join(outputRoot, "capture", "runs"));
    assert.equal(runs.length, 1);
    const runDirectory = path.join(outputRoot, "capture", "runs", runs[0]);
    const manifest = JSON.parse(await readFile(path.join(runDirectory, "manifest.json"), "utf8"));
    const events = await readFile(path.join(runDirectory, "events.jsonl"), "utf8");
    assert.equal(manifest.status, "success");
    assert.match(events, /validation\.package\.completed/);
    assert.ok(await readFile(path.join(runDirectory, "command/result.json"), "utf8"));
  } finally {
    await rm(outputRoot, { recursive: true, force: true });
  }
});

test("fails a command when requested observability output cannot be initialized", async () => {
  const previous = process.exitCode, workspaceRoot = await mkdtemp(path.join(tmpdir(), "cw-output-init-"));
  try {
    await writeFile(path.join(workspaceRoot, ".output"), "not a directory");
    await runCli(["validate", "packages", "--output-dir", ".output"], { cwd: workspaceRoot, environment: {} });
    assert.equal(process.exitCode, 1);
  } finally { process.exitCode = previous; await rm(workspaceRoot, { recursive: true, force: true }); }
});

test("the executable package exposes only the supported cw bin command", async () => {
  const manifest = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  assert.deepEqual(manifest.bin, { cw: "./bin/cw.mjs" });
});

test("repository-wide validation remains outside the platform CLI command surface", () => {
  assert.throws(() => parseArguments(["validate", "repository"]), /Validation command must be packages/);
});

test("direct profile-sensitive commands reject a profile that conflicts with the loaded environment file", async () => {
  const previous = process.exitCode;
  const workspaceRoot = await mkdtemp(path.join(tmpdir(), "cw-profile-guard-"));
  try {
    await writeFile(path.join(workspaceRoot, ".env.preview"), "CW_EXECUTION_PROFILE=production\n");
    await runCli([
      "workflow", "deploy",
      "--app", "idea-garden",
      "--profile", "preview",
      "--env-file", ".env.preview"
    ], { cwd: workspaceRoot, environment: {} });
    assert.equal(process.exitCode, 1);
  } finally {
    process.exitCode = previous;
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

test("explicit artifact paths resolve against the selected application root", () => {
  const appRoot = path.resolve("/tmp/registered-workspaces/apps/example");
  assert.equal(resolveArtifactDirectory(appRoot, "artifacts/site"), path.join(appRoot, "artifacts/site"));
  assert.equal(resolveArtifactDirectory(appRoot, "/tmp/shared/artifact"), path.resolve("/tmp/shared/artifact"));
  assert.equal(resolveArtifactDirectory(appRoot, undefined), undefined);
});

test("rejects prototype-sensitive and malformed option names", () => {
  for (const option of ["__proto__", "constructor", "prototype", "toString"]) {
    assert.throws(() => parseArguments(["build", "--" + option, "value"]), /Unsupported option for build/);
  }
  assert.throws(() => parseArguments(["build", "--"]), /Unsupported option for build/);
  assert.throws(() => parseArguments(["build", "---app", "value"]), /Unsupported option for build/);
});

test("validates option types, duplicates and missing values", () => {
  assert.deepEqual(parseArguments(["build", "--json", "--all"]), {
    command: "build", mode: undefined, options: { json: true, all: true }
  });
  assert.throws(() => parseArguments(["build", "--json", "true"]), /Unexpected argument: true/);
  assert.throws(() => parseArguments(["build", "--app"]), /requires a value/);
  assert.throws(() => parseArguments(["build", "--app", "--json"]), /requires a value/);
  assert.throws(() => parseArguments(["build", "--app", ""]), /requires a value/);
  assert.throws(() => parseArguments(["build", "--json", "--json"]), /may be specified only once/);
  assert.throws(() => parseArguments(["build", "--app", "one", "--app", "two"]), /may be specified only once/);
});

test("rejects unsupported command modes and option combinations", () => {
  assert.throws(() => parseArguments(["workflow", "migrate", "inspect"]), /Unsupported command: workflow/);
  assert.throws(() => parseArguments(["apps", "inspect"]), /Unsupported command: apps/);
  assert.throws(() => parseArguments(["apps", "toString"]), /Unsupported command: apps/);
  assert.throws(() => parseArguments(["deploy", "--all"]), /Unsupported option for deploy/);
  assert.throws(() => parseArguments(["diagnostics", "verify", "--json"]), /Unsupported option for diagnostics/);
  assert.throws(() => parseArguments(["workspaces", "prepare", "--json"]), /Unsupported option for workspaces/);
});

test("rejects commands when their required subcommand is omitted", () => {
  assert.throws(() => parseArguments(["migrate"]), /Migration command must be validate, status, plan or apply/);
  assert.throws(() => parseArguments(["validate"]), /Validation command must be packages/);
  assert.throws(() => parseArguments(["diagnostics"]), /Diagnostics command must be verify/);
  assert.throws(() => parseArguments(["workspaces"]), /Workspace command must be prepare/);
});

test("parses provider-neutral migration lifecycle commands without a deployment profile", () => {
  assert.deepEqual(parseArguments(["migrate", "validate", "--app", "idea-garden"]), { command: "migrate", mode: "validate", options: { app: "idea-garden" } });
  assert.equal(parseArguments(["migrate", "status", "--app", "idea-garden"]).mode, "status");
  assert.deepEqual(parseArguments(["migrate", "plan", "--app", "idea-garden", "--target", "003_add_tags.sql", "--steps", "2"]), { command: "migrate", mode: "plan", options: { app: "idea-garden", target: "003_add_tags.sql", steps: "2" } });
  assert.throws(() => parseArguments(["migrate", "apply", "--profile", "preview"]), /Unsupported option/);
  assert.equal(parseArguments(["workflow", "migrate", "status", "--app", "idea-garden"]).mode, "migrate:status");
  assert.throws(() => parseArguments(["migrate", "plan", "--steps", "0"]), /positive safe integer/);
  assert.throws(() => parseArguments(["migrate", "plan", "--target", "../bad.sql"]), /migration filename/);
});

test("CLI executes profile-free migration source validation directly and through workflow orchestration", async () => {
  const workspaceRoot = path.resolve(process.cwd(), "../../..");
  const directory = await mkdtemp(path.join(tmpdir(), "cw-migrate-cli-"));
  const original = process.stdout.write;
  let printed = "";
  process.stdout.write = value => { printed += String(value); return true; };
  try {
    const environment = { CW_OPERATION_JOURNAL: path.join(directory, "operations.jsonl") };
    await runCli(["command", "prepare", "--text", "cw migrate validate --app idea-garden"], { cwd: workspaceRoot, environment: { CW_EXECUTION_PROFILE: "preview" } });
    await runCli(["migrate", "validate", "--app", "idea-garden"], { cwd: workspaceRoot, environment });
    assert.match(printed, /migrate:validate/);
    printed = "";
    await runCli(["workflow", "migrate", "validate", "--app", "idea-garden"], { cwd: workspaceRoot, environment });
    assert.match(printed, /migrate workflow.*success/);
    assert.match(await readFile(environment.CW_OPERATION_JOURNAL, "utf8"), /migrate:validate/);
  } finally {
    process.stdout.write = original;
    await rm(directory, { recursive: true, force: true });
  }
});
