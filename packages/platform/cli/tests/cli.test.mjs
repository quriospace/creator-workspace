import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { parseArguments } from "../src/cli.mjs";
import { runCli } from "../src/main.mjs";
import { outputOperationSummary, outputValidationSummary } from "../src/runtime.mjs";

test("thin executable delegates to an importable CLI entrypoint", () => {
  assert.equal(typeof runCli, "function");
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
    contractsOnly: true,
    packages: [{
      id: "@creator-workspace/example",
      relative: "packages/example",
      manifest: { name: "@creator-workspace/example", scripts: { test: "node --test" } }
    }]
  };
  process.stdout.write = value => { printed += String(value); return true; };
  try {
    outputValidationSummary(result);
    assert.match(printed, /Package contracts validated: 1 package\./);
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


test("launches the local observability inspector through the CLI", async () => {
  const workspaceRoot = path.resolve(process.cwd(), "../../..");
  const originalOnce = process.once;
  const originalWrite = process.stdout.write;
  let printed = "";
  process.once = function (event, listener) {
    if (event === "SIGINT") {
      process.nextTick(listener);
      return this;
    }
    return originalOnce.call(this, event, listener);
  };
  process.stdout.write = value => { printed += String(value); return true; };
  try {
    await runCli(["inspect", "--port", "0"], { cwd: workspaceRoot, environment: {} });
    assert.match(printed, /Observability inspector: http:\/\/127\.0\.0\.1:\\d+/);
    assert.match(printed, /Press Ctrl\+C to stop/);
  } finally {
    process.once = originalOnce;
    process.stdout.write = originalWrite;
  }
});

test("root inspect script forwards to the public CLI", async () => {
  const workspaceRoot = path.resolve(process.cwd(), "../../..");
  const manifest = JSON.parse(await readFile(path.join(workspaceRoot, "package.json"), "utf8"));
  assert.equal(manifest.scripts.inspect, "npm run cw -- inspect");
});

test("parses standalone operation commands", () => {
  assert.deepEqual(parseArguments(["deploy", "--profile", "preview", "--artifact", "dist", "--dry-run"]), {
    command: "deploy", mode: undefined, options: { profile: "preview", artifact: "dist", "dry-run": true }
  });
  assert.equal(parseArguments(["migrate", "plan", "--profile", "preview"]).mode, "plan");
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

test("parses the local observability inspector command", () => {
  assert.deepEqual(parseArguments(["inspect"]), { command: "inspect", mode: undefined, options: {} });
  assert.deepEqual(parseArguments(["inspect", "--output-dir", ".output", "--port", "4321"]), {
    command: "inspect", mode: undefined, options: { "output-dir": ".output", port: "4321" }
  });
  assert.throws(() => parseArguments(["inspect", "--dry-run"]), /Unsupported option/);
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

test("parses registered tool lifecycle commands and rejects removed cleanup commands", () => {
  assert.deepEqual(parseArguments(["tools", "list"]), { command: "tools", mode: "list", options: {} });
  assert.deepEqual(parseArguments(["tools", "list", "--result-file", ".output/tools.json"]), { command: "tools", mode: "list", options: { "result-file": ".output/tools.json" } });
  assert.deepEqual(parseArguments(["tools", "deploy", "--tool", "browser-mcp", "--profile", "preview"]), {
    command: "tools", mode: "deploy", options: { tool: "browser-mcp", profile: "preview" }
  });
  assert.deepEqual(parseArguments(["tools", "deploy", "--tool", "browser-mcp"]), {
    command: "tools", mode: "deploy", options: { tool: "browser-mcp" }
  });
  assert.throws(() => parseArguments(["tools", "cleanup", "--tool", "browser-mcp"]), /must be list or deploy/);
  assert.throws(() => parseArguments(["tools", "unknown"]), /must be list or deploy/);
});
