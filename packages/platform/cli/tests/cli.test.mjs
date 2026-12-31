import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { parseArguments } from "../src/cli.mjs";
import { runCli, runCommandLifecycle } from "../src/main.mjs";
import { createRestrictedSubprocessEnvironment } from "../src/subprocess-environment.mjs";
import { loadEnvironment } from "../src/environment.mjs";
import { outputOperationSummary, outputValidationSummary, renderPlatformEvent, writeResult } from "../src/runtime.mjs";
import { createPlatformRedactor } from "@creator-workspace/platform-observability";
import { resolveArtifactDirectory } from "../src/commands/operations.mjs";
import { createRestrictedSubprocessEnvironment } from "../src/subprocess-environment.mjs";

test("subprocess preparation and diagnostics environments use an explicit allowlist", () => {
  const restricted = createRestrictedSubprocessEnvironment({
    PATH: "/usr/bin",
    HOME: "/home/runner",
    CI: "true",
    GITHUB_ACTIONS: "true",
    CLOUDFLARE_API_TOKEN: "cloudflare-secret",
    SUPABASE_SERVICE_ROLE_KEY: "supabase-secret",
    DATA_DATABASE_URL: "database-secret",
    CUSTOM_ENV_FILE_SECRET: "arbitrary-secret",
    CW_RESULT_FILE: "result.json",
    CW_OUTPUT_DIR: ".output"
  });

  assert.deepEqual(restricted, {
    PATH: "/usr/bin",
    HOME: "/home/runner",
    CI: "true",
    GITHUB_ACTIONS: "true"
  });
  assert.equal(Object.hasOwn(restricted, "CUSTOM_ENV_FILE_SECRET"), false);
  assert.equal(Object.hasOwn(restricted, "CW_RESULT_FILE"), false);
});


test("subprocess preparation and diagnostics environments use an explicit allowlist", () => {
  const restricted = createRestrictedSubprocessEnvironment({
    PATH: "/usr/bin",
    HOME: "/home/runner",
    CI: "true",
    GITHUB_ACTIONS: "true",
    CLOUDFLARE_API_TOKEN: "cloudflare-secret",
    SUPABASE_SERVICE_ROLE_KEY: "supabase-secret",
    DATA_DATABASE_URL: "database-secret",
    CUSTOM_ENV_FILE_SECRET: "arbitrary-secret",
    CW_RESULT_FILE: "result.json",
    CW_OUTPUT_DIR: ".output"
  });

  assert.deepEqual(restricted, {
    PATH: "/usr/bin",
    HOME: "/home/runner",
    CI: "true",
    GITHUB_ACTIONS: "true"
  });
  assert.equal(Object.hasOwn(restricted, "CUSTOM_ENV_FILE_SECRET"), false);
  assert.equal(Object.hasOwn(restricted, "CW_RESULT_FILE"), false);
});

test("thin executable delegates to an importable CLI entrypoint", () => {
  assert.equal(typeof runCli, "function");
});

test("clean is a platform CLI command", () => {
  assert.deepEqual(parseArguments(["clean"]), { command: "clean", mode: undefined, options: {} });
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
  assert.equal(parseArguments(["workspaces", "list", "--json"]).mode, "list");
  assert.equal(parseArguments(["workspaces", "resolve", "--workspace", "creator-workspace-kit"]).mode, "resolve");
  assert.throws(() => parseArguments(["workspaces", "plan", "--json"]), /Workspace command must be prepare, list or resolve/);
});

test("application resolution writes GitHub outputs through the command module", async () => {
  const previousExitCode = process.exitCode;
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
    process.exitCode = previousExitCode;
    await rm(directory, { recursive: true, force: true });
  }
});

test("command preparation discovers and resolves applications across registered workspaces", async () => {
  const previousExitCode = process.exitCode;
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
        tests: { live: { preview: "./tests/live.mjs", production: "./tests/live.mjs" } },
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
    process.exitCode = previousExitCode;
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

test("prints concise validation summaries without exposing manifests", () => {
  const original = process.stdout.write;
  let printed = "";
  const result = {
    scope: "packages", status: "success",
    counts: { passed: 2, failed: 0, blocked: 0, skipped: 1 },
    results: [
      { scope: "packages", ownerId: "@example/pkg", checkId: "unit-tests", status: "passed", manifest: { scripts: {} } },
      { scope: "packages", ownerId: "@example/pkg", checkId: "browser-tests", status: "skipped", reason: "requires browser tag" }
    ]
  };
  process.stdout.write = value => { printed += String(value); return true; };
  try {
    outputValidationSummary(result, false);
    assert.match(printed, /packages validation success: 2 passed, 0 failed/);
    assert.match(printed, /SKIP @example[/]pkg browser-tests: requires browser tag/);
    assert.doesNotMatch(printed, /manifest|scripts|\{/);
    printed = "";
    outputValidationSummary(result, true);
    const json = JSON.parse(printed);
    assert.equal(json.scope, "packages");
    assert.deepEqual(json.results, [
      { scope: "packages", ownerId: "@example/pkg", checkId: "unit-tests", status: "passed" },
      { scope: "packages", ownerId: "@example/pkg", checkId: "browser-tests", status: "skipped", reason: "requires browser tag" }
    ]);
  } finally { process.stdout.write = original; }
});


test("validation diagnostics are redacted in text, JSON and structured result files", async () => {
  const original = process.stdout.write;
  const workspaceRoot = await mkdtemp(path.join(tmpdir(), "cw-validation-redaction-"));
  const secret = "validation-diagnostic-secret-value";
  const redactor = createPlatformRedactor({ CUSTOM_SECRET: secret });
  const result = {
    scope: "packages", status: "failure",
    counts: { passed: 0, failed: 1, blocked: 0, skipped: 0 },
    results: [{
      scope: "packages", ownerId: "@example/pkg", checkId: "unit-tests",
      status: "failed", diagnostic: "Script diagnostic exposed " + secret
    }]
  };
  let printed = "";
  process.stdout.write = value => { printed += String(value); return true; };
  try {
    outputValidationSummary(result, false, redactor);
    assert.doesNotMatch(printed, new RegExp(secret));
    assert.ok(printed.includes("Script diagnostic exposed [redacted]"));
    printed = "";
    outputValidationSummary(result, true, redactor);
    const json = JSON.parse(printed);
    assert.doesNotMatch(printed, new RegExp(secret));
    assert.ok(json.results[0].diagnostic.includes("[redacted]"));
    const resultFile = path.join(workspaceRoot, "validation-result.json");
    await writeResult(resultFile, result, workspaceRoot, redactor);
    const persisted = await readFile(resultFile, "utf8");
    assert.doesNotMatch(persisted, new RegExp(secret));
    assert.ok(JSON.parse(persisted).results[0].diagnostic.includes("[redacted]"));
  } finally {
    process.stdout.write = original;
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});
test("validation summaries show discovered and selected owners with planned/executed checks", () => {
  const original = process.stdout.write;
  let printed = "";
  const result = {
    scope: "packages",
    status: "success",
    counts: { passed: 1, failed: 0, blocked: 0, skipped: 1 },
    inventory: {
      workspaces: { discovered: [{ id: "workspace", path: "." }], selected: [{ id: "workspace", path: "." }] },
      packages: {
        discovered: [{ id: "opted", path: "packages/opted" }, { id: "ordinary", path: "packages/ordinary" }],
        selected: [{ id: "opted", path: "packages/opted" }, { id: "ordinary", path: "packages/ordinary" }],
      },
      applications: { discovered: [], selected: [] },
      checks: {
        planned: [{ ownerId: "@example/opted", ownerPath: "packages/opted", checkId: "unit-tests", executor: "script", script: "test", required: true }],
        executed: [{ ownerId: "@example/opted", checkId: "unit-tests" }]
      }
    },
    results: [{ scope: "packages", ownerId: "@example/opted", ownerPath: "packages/opted", checkId: "unit-tests", executor: "script", script: "test", status: "passed", durationMs: 12, exitCode: 0 }]
  };
  process.stdout.write = value => { printed += String(value); return true; };
  try {
    outputValidationSummary(result, false);
    assert.ok(printed.includes("PACKAGE ordinary (packages/ordinary)"));
    assert.doesNotMatch(printed, /eligible|excluded/i);
    assert.match(printed, /PLAN @example\/opted \[packages\/opted\] \/ unit-tests — script \(test\) required/);
    assert.match(printed, /Checks: 1 planned, 1 executed/);
    printed = "";
    outputValidationSummary(result, true);
    const json = JSON.parse(printed);
    assert.deepEqual(json.inventory, result.inventory);
    assert.equal(json.results[0].durationMs, 12);
    assert.equal(json.results[0].exitCode, 0);
  } finally {
    process.stdout.write = original;
  }
});

test("parses standalone operation commands", () => {
  assert.deepEqual(parseArguments(["deploy", "--profile", "preview", "--artifact", "dist", "--dry-run"]), {
    command: "deploy", mode: undefined, options: { profile: "preview", artifact: "dist", "dry-run": true }
  });
  assert.equal(parseArguments(["migrate", "plan", "--profile", "preview"]).mode, "plan");
});

test("parses application, package and workspace registry commands and selectors", () => {
  assert.equal(parseArguments(["packages", "list", "--json"]).mode, "list");
  assert.deepEqual(parseArguments(["packages", "resolve", "--package", "@example/pkg"]), { command: "packages", mode: "resolve", options: { package: "@example/pkg" } });
  assert.deepEqual(parseArguments(["workspaces", "resolve", "--workspace", "creator-workspace-kit"]), { command: "workspaces", mode: "resolve", options: { workspace: "creator-workspace-kit" } });
  assert.equal(parseArguments(["apps", "list", "--json"]).mode, "list");
  assert.equal(parseArguments(["apps", "list", "--output-dir", ".output"]).options["output-dir"], ".output");
  assert.deepEqual(parseArguments([
    "--env-file-if-present", ".env.preview", "--output-dir", ".output",
    "--result-file", "result.json", "apps", "list", "--json"
  ]), {
    command: "apps", mode: "list",
    options: { "env-file-if-present": ".env.preview", "output-dir": ".output", "result-file": "result.json", json: true }
  });
  assert.deepEqual(parseArguments([
    "workspaces", "prepare", "--output-dir", ".capture", "--result-file", "prepare.json"
  ]), {
    command: "workspaces", mode: "prepare",
    options: { "output-dir": ".capture", "result-file": "prepare.json" }
  });
  assert.throws(() => parseArguments(["--output-dir"]), /requires a value/);
  assert.throws(() => parseArguments(["apps", "list", "--output-dir", ".one", "--output-dir", ".two"]), /may be specified only once/);
  assert.throws(() => parseArguments(["--env-file", ".env", "apps", "list", "--env-file-if-present", ".env.preview"]), /either --env-file or --env-file-if-present/);
  assert.deepEqual(parseArguments(["apps", "resolve", "--app", "idea-garden", "--require-migrations"]), {
    command: "apps", mode: "resolve", options: { app: "idea-garden", "require-migrations": true }
  });
  assert.equal(parseArguments(["build", "--all"]).options.all, true);
  assert.equal(parseArguments(["test", "--app", "idea-garden", "--env-file", ".env.preview"]).options["env-file"], ".env.preview");
  assert.deepEqual(parseArguments(["--env-file-if-present", ".env.preview", "validate", "packages"]), {
    command: "validate",
    mode: "packages",
    options: { "env-file-if-present": ".env.preview" }
  });
  assert.equal(parseArguments(["workflow", "deploy", "--app", "idea-garden", "--env-file-if-present", ".env.preview"]).options["env-file-if-present"], ".env.preview");
  assert.throws(() => parseArguments(["test", "--env-file", ".env", "--env-file-if-present", ".env.preview"]), /either --env-file or --env-file-if-present/);
});

test("parses registry-driven validation scopes, selectors and tags", () => {
  assert.deepEqual(parseArguments(["validate", "packages", "--package", "@creator-workspace/example", "--workspace", "creator-workspace-kit", "--tag", "browser,security"]), {
    command: "validate", mode: "packages", options: { package: "@creator-workspace/example", workspace: "creator-workspace-kit", tag: "browser,security" }
  });
  assert.deepEqual(parseArguments(["validate", "apps", "--app", "idea-garden"]), {
    command: "validate", mode: "apps", options: { app: "idea-garden" }
  });
  assert.deepEqual(parseArguments(["validate", "workspaces", "--workspace", "creator-workspace-kit"]), {
    command: "validate", mode: "workspaces", options: { workspace: "creator-workspace-kit" }
  });
  assert.deepEqual(parseArguments(["validate", "workspaces"]), {
    command: "validate", mode: "workspaces", options: {}
  });
  assert.deepEqual(parseArguments(["validate", "plan", "--scope", "apps", "--tag", "live"]), {
    command: "validate", mode: "plan", options: { scope: "apps", tag: "live" }
  });
  assert.equal(parseArguments(["validate", "workspaces", "--all"]).options.all, true);
  assert.throws(() => parseArguments(["validate", "packages", "--scope", "apps"]), /Unsupported option/);
  assert.throws(() => parseArguments(["validate", "apps", "--package", "x"]), /Unsupported option/);
  assert.throws(() => parseArguments(["validate", "packages", "--include-dependents"]), /Unsupported option/);
  assert.throws(() => parseArguments(["validate", "workspaces", "--app", "idea-garden"]), /Unsupported option/);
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

test("targeting a package with scripts.test runs inferred unit tests without opt-in metadata", async () => {
  const workspaceRoot = await mkdtemp(path.join(tmpdir(), "cw-validation-discovery-"));
  const previous = process.exitCode;
  try {
    await mkdir(path.join(workspaceRoot, "packages", "example"), { recursive: true });
    await writeFile(path.join(workspaceRoot, "package.json"), JSON.stringify({
      name: "example-workspace", version: "1.0.0",
      creatorWorkspace: { contractVersion: 1, workspaces: [], applications: { roots: [] } }
    }));
    await writeFile(path.join(workspaceRoot, "packages", "example", "package.json"), JSON.stringify({
      name: "@example/package", version: "1.0.0",
      scripts: { test: "node -e 'process.exit(0)'" }
    }));
    const resultFile = path.join(workspaceRoot, "validation-result.json");
    await runCli(["validate", "packages", "--package", "@example/package", "--result-file", resultFile], {
      cwd: workspaceRoot,
      environment: { PATH: process.env.PATH, HOME: process.env.HOME }
    });
    assert.equal(process.exitCode, previous);
    const result = JSON.parse(await readFile(resultFile, "utf8"));
    assert.equal(result.status, "success");
    assert.deepEqual(result.selected, ["@example/package"]);
    assert.deepEqual(result.counts, { passed: 1, failed: 0, blocked: 0, skipped: 0 });
    assert.equal(result.results[0].checkId, "unit-tests");
    assert.equal(result.results[0].status, "passed");
  } finally {
    process.exitCode = previous;
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});
test("direct cw validate still loads the default .env and records check events", async () => {
  const workspaceRoot = await mkdtemp(path.join(tmpdir(), "cw-validation-output-"));
  try {
    await mkdir(path.join(workspaceRoot, "packages", "example"), { recursive: true });
    await writeFile(path.join(workspaceRoot, "package.json"), JSON.stringify({
      name: "example-workspace", version: "1.0.0",
      creatorWorkspace: { contractVersion: 1, workspaces: [], applications: { roots: [] } }
    }));
    await writeFile(path.join(workspaceRoot, "packages", "example", "package.json"), JSON.stringify({
      name: "@example/package", version: "1.0.0",
      scripts: { test: `node -e "process.exit(0)"` },
      creatorWorkspaceValidation: { checks: [] }
    }));
    const environmentFile = path.join(workspaceRoot, ".env");
    await writeFile(environmentFile, "CW_OUTPUT_DIR=capture\n");
    await runCli(["validate", "packages"], {
      cwd: workspaceRoot, environment: { PATH: process.env.PATH, HOME: process.env.HOME }
    });
    const runs = await readdir(path.join(workspaceRoot, "capture", "runs"));
    assert.equal(runs.length, 1);
    const runDirectory = path.join(workspaceRoot, "capture", "runs", runs[0]);
    const manifest = JSON.parse(await readFile(path.join(runDirectory, "manifest.json"), "utf8"));
    const events = await readFile(path.join(runDirectory, "events.jsonl"), "utf8");
    assert.equal(manifest.status, "success");
    assert.match(events, /validation\.check\.completed/);
    assert.ok(await readFile(path.join(runDirectory, "command/result.json"), "utf8"));
  } finally {
    process.exitCode = previous;
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

test("read-only validation plans do not load the default environment file", async () => {
  const workspaceRoot = await mkdtemp(path.join(tmpdir(), "cw-validation-plan-no-env-"));
  const previous = process.exitCode;
  const originalWrite = process.stdout.write;
  let printed = "";
  try {
    await writeFile(path.join(workspaceRoot, "package.json"), JSON.stringify({
      name: "validation-plan-workspace", version: "1.0.0",
      creatorWorkspace: { contractVersion: 1, workspaces: [], applications: { roots: [] } }
    }));
    await writeFile(path.join(workspaceRoot, ".env"), "INVALID_ASSIGNMENT\\n");
    process.stdout.write = value => { printed += String(value); return true; };
    await runCli(["validate", "plan", "--scope", "packages", "--json"], {
      cwd: workspaceRoot, environment: {}
    });
    assert.equal(process.exitCode, previous);
    assert.deepEqual(JSON.parse(printed.trim().split("\n").at(-1)).checks, []);
  } finally {
    process.stdout.write = originalWrite;
    process.exitCode = previous;
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

test("registry-only commands do not load the default environment file", async () => {
  const workspaceRoot = await mkdtemp(path.join(tmpdir(), "cw-registry-no-env-"));
  const previous = process.exitCode;
  try {
    await writeFile(path.join(workspaceRoot, "package.json"), JSON.stringify({
      name: "registry-only-workspace", version: "1.0.0",
      creatorWorkspace: { contractVersion: 1, workspaces: [], applications: { roots: [] } }
    }));
    await writeFile(path.join(workspaceRoot, ".env"), "INVALID_ASSIGNMENT\\n");
    await runCli(["workspaces", "list", "--json"], { cwd: workspaceRoot, environment: {} });
    assert.equal(process.exitCode, previous);
  } finally {
    process.exitCode = previous;
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

test("global CLI options apply before and after commands and load environment for discovery", async () => {
  const workspaceRoot = await mkdtemp(path.join(tmpdir(), "cw-global-options-"));
  const previous = process.exitCode;
  try {
    await writeFile(path.join(workspaceRoot, "package.json"), JSON.stringify({
      name: "global-options-workspace", version: "1.0.0",
      creatorWorkspace: { contractVersion: 1, workspaces: [], applications: { roots: [] } }
    }));
    await writeFile(path.join(workspaceRoot, ".env.local"), "CW_OUTPUT_DIR=capture");
    await runCli([
      "--env-file-if-present", ".env.local",
      "workspaces", "list", "--json",
      "--result-file", path.join(workspaceRoot, "result.json")
    ], { cwd: workspaceRoot, environment: {} });
    const result = JSON.parse(await readFile(path.join(workspaceRoot, "result.json"), "utf8"));
    assert.equal(result.status, "success");
    assert.equal(result.result.length, 1);
    const runs = await readdir(path.join(workspaceRoot, "capture", "runs"));
    assert.equal(runs.length, 1);
    const manifest = JSON.parse(await readFile(path.join(workspaceRoot, "capture", "runs", runs[0], "manifest.json"), "utf8"));
    assert.equal(manifest.status, "success");
  } finally {
    process.exitCode = previous;
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

test("read-only validation plans do not load the default environment file", async () => {
  const workspaceRoot = await mkdtemp(path.join(tmpdir(), "cw-validation-plan-no-env-"));
  const previous = process.exitCode;
  const originalWrite = process.stdout.write;
  let printed = "";
  try {
    await writeFile(path.join(workspaceRoot, "package.json"), JSON.stringify({
      name: "validation-plan-workspace", version: "1.0.0",
      creatorWorkspace: { contractVersion: 1, workspaces: [], applications: { roots: [] } }
    }));
    await writeFile(path.join(workspaceRoot, ".env"), "INVALID_ASSIGNMENT\\n");
    process.stdout.write = value => { printed += String(value); return true; };
    await runCli(["validate", "plan", "--scope", "packages", "--json"], {
      cwd: workspaceRoot, environment: {}
    });
    assert.equal(process.exitCode, previous);
    assert.deepEqual(JSON.parse(printed).checks, []);
  } finally {
    process.stdout.write = originalWrite;
    process.exitCode = previous;
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

test("registry-only commands do not load the default environment file", async () => {
  const workspaceRoot = await mkdtemp(path.join(tmpdir(), "cw-registry-no-env-"));
  const previous = process.exitCode;
  try {
    await writeFile(path.join(workspaceRoot, "package.json"), JSON.stringify({
      name: "registry-only-workspace", version: "1.0.0",
      creatorWorkspace: { contractVersion: 1, workspaces: [], applications: { roots: [] } }
    }));
    await writeFile(path.join(workspaceRoot, ".env"), "INVALID_ASSIGNMENT\\n");
    await runCli(["workspaces", "list", "--json"], { cwd: workspaceRoot, environment: {} });
    assert.equal(process.exitCode, previous);
  } finally {
    process.exitCode = previous;
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

test("global CLI options apply before and after commands and load environment for discovery", async () => {
  const workspaceRoot = await mkdtemp(path.join(tmpdir(), "cw-global-options-"));
  const previous = process.exitCode;
  try {
    await writeFile(path.join(workspaceRoot, "package.json"), JSON.stringify({
      name: "global-options-workspace", version: "1.0.0",
      creatorWorkspace: { contractVersion: 1, workspaces: [], applications: { roots: [] } }
    }));
    await writeFile(path.join(workspaceRoot, ".env.local"), "CW_OUTPUT_DIR=capture");
    await runCli([
      "--env-file-if-present", ".env.local",
      "workspaces", "list", "--json",
      "--result-file", path.join(workspaceRoot, "result.json")
    ], { cwd: workspaceRoot, environment: {} });
    const result = JSON.parse(await readFile(path.join(workspaceRoot, "result.json"), "utf8"));
    assert.equal(result.status, "success");
    assert.equal(result.result.length, 1);
    const runs = await readdir(path.join(workspaceRoot, "capture", "runs"));
    assert.equal(runs.length, 1);
    const manifest = JSON.parse(await readFile(path.join(workspaceRoot, "capture", "runs", runs[0], "manifest.json"), "utf8"));
    assert.equal(manifest.status, "success");
  } finally {
    process.exitCode = previous;
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

test("failed validation is persisted as a failed observability run", async () => {
  const previous = process.exitCode, workspaceRoot = await mkdtemp(path.join(tmpdir(), "cw-validation-failure-"));
  try {
    await mkdir(path.join(workspaceRoot, "packages", "example"), { recursive: true });
    await writeFile(path.join(workspaceRoot, "package.json"), JSON.stringify({
      name: "example-workspace", version: "1.0.0",
      creatorWorkspace: { contractVersion: 1, workspaces: [], applications: { roots: [] } }
    }));
    await writeFile(path.join(workspaceRoot, "packages", "example", "package.json"), JSON.stringify({
      name: "@example/failing-package", version: "1.0.0",
      scripts: { test: "node -e 'process.exit(1)'" },
      creatorWorkspaceValidation: { checks: [] }
    }));
    await runCli(["validate", "packages", "--output-dir", ".output"], {
      cwd: workspaceRoot, environment: { PATH: process.env.PATH, HOME: process.env.HOME }
    });
    assert.equal(process.exitCode, 1);
    const runs = await readdir(path.join(workspaceRoot, ".output", "runs"));
    assert.equal(runs.length, 1);
    const manifest = JSON.parse(await readFile(path.join(workspaceRoot, ".output", "runs", runs[0], "manifest.json"), "utf8"));
    assert.equal(manifest.status, "failure");
  } finally { process.exitCode = previous; await rm(workspaceRoot, { recursive: true, force: true }); }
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
  assert.throws(() => parseArguments(["validate", "repository"]), /Validation command must be packages, apps, workspaces or plan/);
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


test("preparation and diagnostics subprocesses receive only the explicit runtime environment allowlist", async () => {
  const previous = process.exitCode;
  const directory = await mkdtemp(path.join(tmpdir(), "cw-subprocess-env-"));
  const envFile = path.join(directory, ".env.preview");
  const outputFile = path.join(directory, "github-output");
  try {
    await writeFile(envFile, [
      "CLOUDFLARE_API_TOKEN=environment-file-cloudflare-secret",
      "CUSTOM_ENV_FILE_SECRET=environment-file-custom-secret",
      "CW_ENV_FILE=environment-file-path",
      ""
    ].join("\n"));
    const environment = await loadEnvironment({
      envFile,
      cwd: directory,
      baseEnvironment: {
        PATH: process.env.PATH || "",
        HOME: process.env.HOME || "",
        GITHUB_OUTPUT: outputFile,
        CW_RESULT_FILE: path.join(directory, "result.json"),
        CW_DIAGNOSTICS_REPORT: path.join(directory, "diagnostics.json"),
        WORKFLOW_PRIVATE_VALUE: "workflow-secret"
      }
    });
    const restricted = createRestrictedSubprocessEnvironment(environment);
    assert.equal(restricted.PATH, environment.PATH);
    assert.equal(restricted.HOME, environment.HOME);
    for (const key of [
      "CLOUDFLARE_API_TOKEN",
      "CUSTOM_ENV_FILE_SECRET",
      "CW_ENV_FILE",
      "CW_RESULT_FILE",
      "CW_DIAGNOSTICS_REPORT",
      "WORKFLOW_PRIVATE_VALUE",
      "GITHUB_OUTPUT"
    ]) assert.equal(restricted[key], undefined, key);

    const invocations = [];
    const outcomes = await runCommandLifecycle({
      commandText: "cw validate packages",
      cwd: directory,
      environment,
      outputDirectory: ".output",
      async execute(command, args, options) {
        invocations.push({ command, args, environment: options.env });
        if (args[1] === "command" && args[2] === "execute") {
          await mkdir(path.dirname(options.env.CW_RESULT_FILE), { recursive: true });
          await writeFile(options.env.CW_RESULT_FILE, JSON.stringify({ status: "success" }));
        }
        return { status: 0, error: undefined };
      }
    });
    assert.deepEqual(outcomes, { prepare: "success", execute: "success", diagnostics: "success" });
    assert.equal(invocations.length, 3);
    for (const index of [0, 2]) {
      assert.equal(invocations[index].environment.CLOUDFLARE_API_TOKEN, undefined);
      assert.equal(invocations[index].environment.CUSTOM_ENV_FILE_SECRET, undefined);
      assert.equal(invocations[index].environment.WORKFLOW_PRIVATE_VALUE, undefined);
      assert.equal(invocations[index].environment.CW_ENV_FILE, undefined);
    }
    assert.equal(invocations[1].environment.CLOUDFLARE_API_TOKEN, "environment-file-cloudflare-secret");
    assert.equal(invocations[1].environment.CUSTOM_ENV_FILE_SECRET, "environment-file-custom-secret");
    assert.equal(invocations[2].environment.CW_RESULT_FILE, undefined);
    assert.match(invocations[2].args.join(" "), /diagnostics verify --directory \.output --allow-active-run/);
    assert.match(await readFile(outputFile, "utf8"), /diagnostics-outcome=success/);
  } finally {
    process.exitCode = previous;
    await rm(directory, { recursive: true, force: true });
  }
});

test("command preparation does not load environment files", async () => {
  const previous = process.exitCode;
  const workspaceRoot = path.resolve(process.cwd(), "../../..");
  const directory = await mkdtemp(path.join(tmpdir(), "cw-prepare-env-"));
  const envFile = path.join(directory, ".env.preview");
  try {
    await writeFile(envFile, "CW_EXECUTION_PROFILE=invalid-profile\n");
    await runCli([
      "command",
      "prepare",
      "--text",
      "cw deploy --app idea-garden --env-file " + envFile
    ], { cwd: workspaceRoot, environment: { PATH: process.env.PATH || "" } });
  } finally {
    process.exitCode = previous;
    await rm(directory, { recursive: true, force: true });
  }
});

test("cw clean delegates workspace and command-artifact cleanup to platform packages", async () => {
  const workspaceRoot = await mkdtemp(path.join(tmpdir(), "cw-cli-clean-"));
  try {
    await writeFile(path.join(workspaceRoot, "package.json"), JSON.stringify({
      name: "cleanup-workspace",
      version: "1.0.0",
      creatorWorkspace: {
        contractVersion: 1,
        workspaces: [],
        applications: { roots: [] }
      }
    }));
    await mkdir(path.join(workspaceRoot, "dist"), { recursive: true });
    await writeFile(path.join(workspaceRoot, "dist", "index.html"), "generated");
    await mkdir(path.join(workspaceRoot, ".output", "runs", "run-1"), { recursive: true });
    await writeFile(path.join(workspaceRoot, ".output", "runs", "run-1", "manifest.json"), "{}");
    const nestedRoot = path.join(workspaceRoot, "nested");
    await mkdir(path.join(nestedRoot, ".output", "runs", "nested-run"), { recursive: true });
    await writeFile(path.join(nestedRoot, "package.json"), JSON.stringify({
      name: "nested-workspace", version: "1.0.0",
      creatorWorkspace: { contractVersion: 1, workspaces: [], applications: { roots: [] } }
    }));
    const rootManifest = JSON.parse(await readFile(path.join(workspaceRoot, "package.json"), "utf8"));
    rootManifest.creatorWorkspace.workspaces = ["nested"];
    await writeFile(path.join(workspaceRoot, "package.json"), JSON.stringify(rootManifest));
    await writeFile(path.join(nestedRoot, ".output", "runs", "nested-run", "manifest.json"), "{}");
    const resultFile = path.join(workspaceRoot, "clean-result.json");
    const previous = process.exitCode;
    await runCli(["clean", "--result-file", resultFile], { cwd: workspaceRoot, environment: {} });
    assert.equal(process.exitCode, previous);
    const result = JSON.parse(await readFile(resultFile, "utf8"));
    assert.ok(result.removed.includes("nested/.output"));
    await assert.rejects(readFile(path.join(workspaceRoot, "dist", "index.html")), { code: "ENOENT" });
    await assert.rejects(readFile(path.join(workspaceRoot, ".output", "runs", "run-1", "manifest.json")), { code: "ENOENT" });
    await assert.rejects(readFile(path.join(nestedRoot, ".output", "runs", "nested-run", "manifest.json")), { code: "ENOENT" });
  } finally {
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

test("command lifecycle uses the platform orchestration sequence runner", async () => {
  const workspaceRoot = await mkdtemp(path.join(tmpdir(), "cw-command-lifecycle-"));
  const outputFile = path.join(workspaceRoot, "github-output");
  const previousExitCode = process.exitCode;
  const stdout = {}, stderr = {};
  let printed = "";
  const calls = [];
  try {
    const outcomes = await runCommandLifecycle({
      commandText: "cw validate workspaces",
      cwd: workspaceRoot,
      outputDirectory: ".output",
      environment: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        GITHUB_OUTPUT: outputFile,
        CW_RESULT_FILE: path.join(workspaceRoot, ".output", "result.json"),
        CLOUDFLARE_API_TOKEN: "test-secret-token"
      },
      stdout,
      stderr,
      write(stream, value) {
        if (stream === stdout) printed += value;
      },
      async execute(command, args, options) {
        calls.push({ command, args, env: options.env });
        if (args[1] === "command" && args[2] === "prepare") {
          return { status: 0, signal: null, stdout: "prepared", stderr: "" };
        }
        if (args[1] === "command" && args[2] === "execute") {
          const run = path.join(workspaceRoot, ".output", "runs", "command-run");
          await mkdir(path.join(run, "command"), { recursive: true });
          await writeFile(path.join(run, "manifest.json"), JSON.stringify({
            status: "failure", command: "validate workspaces"
          }));
          await writeFile(path.join(run, "command/stdout.log"), "validation started\n");
          await writeFile(path.join(run, "command/stderr.log"), "test failed\n");
          await writeFile(path.join(run, "events.jsonl"), JSON.stringify({
            type: "validation.check.failed",
            data: { message: "Workspace test failed." }
          }) + "\n");
          return { status: 1, signal: null, stdout: "", stderr: "validation failed" };
        }
        assert.equal(args[1], "diagnostics");
        return { status: 0, signal: null, stdout: "verified", stderr: "" };
      }
    });
    assert.deepEqual(outcomes, {
      prepare: "success", execute: "failure", diagnostics: "success"
    });
    assert.equal(calls.length, 3);
    assert.equal(calls[0].env.CLOUDFLARE_API_TOKEN, undefined);
    assert.equal(calls[1].env.CLOUDFLARE_API_TOKEN, "test-secret-token");
    assert.equal(calls[2].env.CLOUDFLARE_API_TOKEN, undefined);
    assert.match(printed, /command-lifecycle: FAILURE/);
    assert.match(await readFile(outputFile, "utf8"), /execute-outcome=failure/);
    assert.equal(process.exitCode, 1);
  } finally {
    process.exitCode = previousExitCode;
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

test("failed orchestration diagnostics and failure tails are redacted in CLI and persisted JSON output", async () => {
  const workspaceRoot = await mkdtemp(path.join(tmpdir(), "cw-command-secret-failure-"));
  const resultFile = path.join(workspaceRoot, ".output", "result.json");
  const secret = "failing-subprocess-known-environment-secret";
  const previousExitCode = process.exitCode;
  const stdout = {}, stderr = {};
  let printed = "";
  try {
    process.exitCode = previousExitCode;
    const outcomes = await runCommandLifecycle({
      commandText: "cw validate packages",
      cwd: workspaceRoot,
      outputDirectory: ".output",
      environment: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        CW_RESULT_FILE: resultFile,
        API_TOKEN: secret
      },
      write(stream, value) {
        if (stream === stderr) printed += value;
      },
      stdout,
      stderr,
      async execute(command, args) {
        if (args[1] === "command" && args[2] === "execute") {
          return {
            status: 1,
            signal: null,
            stdout: "stdout " + secret,
            stderr: "subprocess failed with " + secret
          };
        }
        return { status: 0, signal: null, stdout: "", stderr: "" };
      }
    });
    assert.equal(outcomes.execute, "failure");
    assert.doesNotMatch(printed, new RegExp(secret));
    assert.match(printed, /\[redacted\]/);
    assert.match(printed, /Process exited with status 1/);
    assert.match(printed, /ENOENT/);
    const [runId] = await readdir(path.join(workspaceRoot, ".output", "runs"));
    const runPath = path.join(workspaceRoot, ".output", "runs", runId);
    const events = await readFile(path.join(runPath, "events.jsonl"), "utf8");
    const stderrLog = await readFile(path.join(runPath, "command/stderr.log"), "utf8");
    assert.doesNotMatch(events, new RegExp(secret));
    assert.doesNotMatch(stderrLog, new RegExp(secret));
    assert.match(events, /\[redacted\]/);
    const envelope = JSON.parse(await readFile(resultFile, "utf8"));
    const failedStep = envelope.lifecycle.steps.find(step => step.id === "execute");
    assert.match(failedStep.diagnostic, /ENOENT/);
    assert.match(failedStep.diagnostic, /Process exited with status 1/);
    assert.match(failedStep.failureTail, /\[redacted\]/);
    assert.doesNotMatch(JSON.stringify(envelope), new RegExp(secret));
  } finally {
    process.exitCode = previousExitCode;
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

test("CLI event rendering redacts secrets from live text and JSON output", () => {
  const original = process.stdout.write;
  const secret = "live-output-secret-value";
  const redactor = createPlatformRedactor({ API_TOKEN: secret });
  let printed = "";
  process.stdout.write = value => { printed += String(value); return true; };
  try {
    renderPlatformEvent({ type: "task.output", data: { stream: "stdout", chunk: "token=" + secret } }, false, redactor);
    assert.doesNotMatch(printed, new RegExp(secret));
    assert.match(printed, /token=\[redacted\]/);
    printed = "";
    renderPlatformEvent({ type: "task.output", data: { stream: "stdout", chunk: secret } }, true, redactor);
    assert.doesNotMatch(printed, new RegExp(secret));
    assert.match(printed, /\[redacted\]/);
  } finally {
    process.stdout.write = original;
  }
});

test("command lifecycle fails closed when the underlying CW result is missing, stale or unsupported", async () => {
  const previousExitCode = process.exitCode;
  for (const scenario of ["missing", "stale", "unsupported"]) {
    const workspaceRoot = await mkdtemp(path.join(tmpdir(), "cw-command-invalid-result-"));
    const resultFile = path.join(workspaceRoot, ".output", "result.json");
    try {
      process.exitCode = previousExitCode;
      if (scenario === "stale") {
        await mkdir(path.dirname(resultFile), { recursive: true });
        await writeFile(resultFile, JSON.stringify({ status: "success", stale: true }));
      }
      const outcomes = await runCommandLifecycle({
        commandText: "cw validate packages",
        cwd: workspaceRoot,
        outputDirectory: ".output",
        environment: { PATH: process.env.PATH, HOME: process.env.HOME, CW_RESULT_FILE: resultFile },
        write() {},
        stdout: {},
        stderr: {},
        async execute(command, args, options) {
          if (args[1] === "command" && args[2] === "execute" && scenario === "unsupported") {
            await mkdir(path.dirname(options.env.CW_RESULT_FILE), { recursive: true });
            await writeFile(options.env.CW_RESULT_FILE, JSON.stringify({ status: "passed" }));
          }
          return { status: 0, signal: null, stdout: "", stderr: "" };
        }
      });
      assert.equal(outcomes.execute, "failure");
      const envelope = JSON.parse(await readFile(resultFile, "utf8"));
      assert.equal(envelope.status, "failure");
      assert.match(envelope.resultError, scenario === "unsupported" ? /status success or failure/ : /ENOENT/);
      const [runId] = await readdir(path.join(workspaceRoot, ".output", "runs"));
      const runPath = path.join(workspaceRoot, ".output", "runs", runId);
      const manifest = JSON.parse(await readFile(path.join(runPath, "manifest.json"), "utf8"));
      assert.equal(manifest.status, "failure");
      const events = await readFile(path.join(runPath, "events.jsonl"), "utf8");
      assert.match(events, /task\.failed/);
    } finally {
      process.exitCode = previousExitCode;
      await rm(workspaceRoot, { recursive: true, force: true });
    }
  }
});

test("diagnostics failure is recorded in the lifecycle task events and final run status", async () => {
  const workspaceRoot = await mkdtemp(path.join(tmpdir(), "cw-command-diagnostics-failure-"));
  const resultFile = path.join(workspaceRoot, ".output", "result.json");
  const previousExitCode = process.exitCode;
  try {
    process.exitCode = previousExitCode;
    const outcomes = await runCommandLifecycle({
      commandText: "cw validate packages",
      cwd: workspaceRoot,
      outputDirectory: ".output",
      environment: { PATH: process.env.PATH, HOME: process.env.HOME, CW_RESULT_FILE: resultFile },
      write() {},
      stdout: {},
      stderr: {},
      async execute(command, args, options) {
        if (args[1] === "command" && args[2] === "execute") {
          await mkdir(path.dirname(options.env.CW_RESULT_FILE), { recursive: true });
          await writeFile(options.env.CW_RESULT_FILE, JSON.stringify({ status: "success" }));
          return { status: 0, signal: null, stdout: "", stderr: "" };
        }
        if (args[1] === "diagnostics") {
          return { status: 1, signal: null, stdout: "", stderr: "diagnostics failed" };
        }
        return { status: 0, signal: null, stdout: "", stderr: "" };
      }
    });
    assert.deepEqual(outcomes, { prepare: "success", execute: "success", diagnostics: "failure" });
    const envelope = JSON.parse(await readFile(resultFile, "utf8"));
    assert.equal(envelope.status, "failure");
    const [runId] = await readdir(path.join(workspaceRoot, ".output", "runs"));
    const runPath = path.join(workspaceRoot, ".output", "runs", runId);
    const manifest = JSON.parse(await readFile(path.join(runPath, "manifest.json"), "utf8"));
    assert.equal(manifest.status, "failure");
    const events = await readFile(path.join(runPath, "events.jsonl"), "utf8");
    assert.match(events, /Verify command diagnostics/);
    assert.match(events, /task\.failed/);
  } finally {
    process.exitCode = previousExitCode;
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

test("command lifecycle fails closed when the stale result cannot be removed", async () => {
  const workspaceRoot = await mkdtemp(path.join(tmpdir(), "cw-command-result-removal-"));
  const resultFile = path.join(workspaceRoot, ".output", "result.json");
  let executed = false;
  try {
    await mkdir(resultFile, { recursive: true });
    await assert.rejects(runCommandLifecycle({
      commandText: "cw validate packages",
      cwd: workspaceRoot,
      outputDirectory: ".output",
      environment: { PATH: process.env.PATH, HOME: process.env.HOME, CW_RESULT_FILE: resultFile },
      stdout: {},
      stderr: {},
      execute() {
        executed = true;
        return { status: 0, signal: null, stdout: "", stderr: "" };
      }
    }));
    assert.equal(executed, false);
  } finally {
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

test("command lifecycle preserves structured results and deployment URLs", async () => {
  const workspaceRoot = await mkdtemp(path.join(tmpdir(), "cw-command-result-"));
  const resultFile = path.join(workspaceRoot, ".output", "result.json");
  const previousExitCode = process.exitCode;
  try {
    const outcomes = await runCommandLifecycle({
      commandText: "cw workflow deploy --app example",
      cwd: workspaceRoot,
      outputDirectory: ".output",
      environment: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        CW_RESULT_FILE: resultFile
      },
      write() {},
      stdout: {},
      stderr: {},
      async execute(command, args, options) {
        if (args[1] === "command" && args[2] === "execute") {
          await mkdir(path.dirname(options.env.CW_RESULT_FILE), { recursive: true });
          await writeFile(options.env.CW_RESULT_FILE, JSON.stringify({
            status: "success",
            deployment: { url: "https://example.workers.dev" }
          }));
        }
        return { status: 0, signal: null, stdout: "", stderr: "" };
      }
    });
    assert.deepEqual(outcomes, {
      prepare: "success", execute: "success", diagnostics: "success"
    });
    const envelope = JSON.parse(await readFile(resultFile, "utf8"));
    assert.equal(envelope.schemaVersion, 1);
    assert.equal(envelope.command, "cw workflow deploy --app example");
    assert.ok(envelope.summary.includes("Deployment URL: https://example.workers.dev/"));
  } finally {
    process.exitCode = previousExitCode;
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});
