import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createTestEnvironment, parseShortcutOptions } from "../scripts/command-options.mjs";
import { runSteps } from "../scripts/step-sequence-runner.mjs";
import { cleanWorkspaceArtifacts } from "../scripts/clean.mjs";
import { createValidationSteps, parseValidationOptions } from "../scripts/validate.mjs";
import { createDeploymentStep } from "../scripts/deploy.mjs";
import { runCli } from "../packages/platform/cli/src/main.mjs";

const root = path.resolve(import.meta.dirname, "..");
const read = file => readFile(path.join(root, file), "utf8");

test("root commands use the installed platform CLI package through flat operational scripts", async () => {
  const manifest = JSON.parse(await read("package.json"));
  assert.equal(manifest.devDependencies["@creator-workspace/platform-cli"], "^0.2.0");
  assert.equal(manifest.scripts.cw, "node node_modules/@creator-workspace/platform-cli/bin/cw.mjs");
  assert.deepEqual(Object.keys(manifest.scripts).sort(), [
    "clean",
    "command",
    "cw",
    "deploy:idea-garden",
    "deploy:idea-garden:dry-run",
    "deploy:identity-hub",
    "deploy:identity-hub:dry-run",
    "test",
    "validate"
  ]);
  assert.equal(manifest.scripts["cw:workspaces:prepare"], undefined);
  assert.equal(manifest.scripts.validate, "node scripts/validate.mjs --output-dir .output");
  assert.equal(manifest.scripts["validate:workspace"], undefined);
  assert.equal(manifest.scripts.integrity, undefined);
  assert.equal(
    manifest.scripts["deploy:idea-garden"],
    "node scripts/deploy.mjs --app idea-garden --env-file-if-present .env.preview --output-dir .output"
  );
  assert.equal(manifest.scripts["deploy:idea-garden:dry-run"], "npm run deploy:idea-garden -- --dry-run");
  assert.equal(
    manifest.scripts["deploy:identity-hub"],
    "node scripts/deploy.mjs --app identity-hub --env-file-if-present .env.preview --output-dir .output"
  );
  assert.equal(manifest.scripts["deploy:identity-hub:dry-run"], "npm run deploy:identity-hub -- --dry-run");
  for (const obsolete of ["validate:workspace", "integrity", "cw:validate:integrity", "test:package-contracts"]) {
    assert.equal(manifest.scripts[obsolete], undefined, obsolete);
  }
  for (const file of [
    "scripts/validate.mjs",
    "scripts/deploy.mjs"
  ]) {
    const source = await read(file);
    if (file === "scripts/validate.mjs") {
      assert.ok(source.includes('args: ["run", "cw", "--", "validate", "workspaces", "--output-dir", outputDirectory]'));
      assert.ok(source.includes("workspace-validation"));
      assert.ok(source.includes("options.envFileIfPresent"));
    } else {
      assert.ok(source.includes("command: process.execPath"));
      assert.ok(source.includes("node_modules/@creator-workspace/platform-cli/bin/cw.mjs"));
    }
    assert.doesNotMatch(source, /packages\/platform\/cli\/bin\/cw\.mjs/);
  }
});


test("root clean command removes generated app and workspace output only", async () => {
  const workspaceRoot = await mkdtemp(path.join(os.tmpdir(), "cw-clean-"));
  const appNames = ["idea-garden", "identity-hub"];
  const generated = ["dist", ".wrangler", ".creator-workspace"];
  try {
    for (const app of appNames) {
      const appRoot = path.join(workspaceRoot, "packages", "apps", app);
      await mkdir(path.join(appRoot, "src"), { recursive: true });
      await writeFile(path.join(appRoot, "package.json"), "{}");
      await writeFile(path.join(appRoot, "src", "index.mjs"), "source");
      for (const directory of generated) {
        await mkdir(path.join(appRoot, directory), { recursive: true });
        await writeFile(path.join(appRoot, directory, "generated.txt"), "generated");
      }
    }
    await mkdir(path.join(workspaceRoot, ".output", "runs", "run-1"), { recursive: true });
    await writeFile(path.join(workspaceRoot, ".output", "runs", "run-1", "manifest.json"), "{}");
    await writeFile(path.join(workspaceRoot, "packages", "apps", "README.md"), "keep");

    const removed = await cleanWorkspaceArtifacts(workspaceRoot);
    assert.equal(removed.length, appNames.length * generated.length + 1);
    assert.deepEqual((await readdir(path.join(workspaceRoot, "packages", "apps", "idea-garden"))).sort(), ["package.json", "src"]);
    assert.deepEqual((await readdir(path.join(workspaceRoot, "packages", "apps", "identity-hub"))).sort(), ["package.json", "src"]);
    assert.equal(await readFile(path.join(workspaceRoot, "packages", "apps", "idea-garden", "src", "index.mjs"), "utf8"), "source");
    assert.equal(await readFile(path.join(workspaceRoot, "packages", "apps", "README.md"), "utf8"), "keep");
    await assert.rejects(readFile(path.join(workspaceRoot, ".output", "runs", "run-1", "manifest.json")), { code: "ENOENT" });
    assert.deepEqual(await cleanWorkspaceArtifacts(workspaceRoot), []);
  } finally {
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

test("root scripts and root tests remain flat", async () => {
  const scripts = await readdir(path.join(root, "scripts"), { withFileTypes: true });
  assert.deepEqual(scripts.filter(entry => entry.isDirectory()), []);
  assert.deepEqual(scripts.filter(entry => entry.isFile()).map(entry => entry.name).sort(), [
    "clean.mjs",
    "command-options.mjs",
    "deploy.mjs",
    "runner.mjs",
    "step-sequence-runner.mjs",
    "validate.mjs"
  ]);
  const tests = await readdir(path.join(root, "tests"), { withFileTypes: true });
  assert.ok(tests.length > 0);
  assert.ok(tests.every(entry => entry.isFile() && entry.name.endsWith(".test.mjs")));
});

test("root validation runner rejects environment-file options by design", () => {
  assert.deepEqual(parseValidationOptions(["--output-dir", ".output"]), {
    outputDirectory: ".output",
    envFile: undefined,
    envFileIfPresent: undefined,
    app: undefined,
    dryRun: false
  });
  assert.throws(
    () => parseValidationOptions(["--env-file-if-present", ".env.preview"]),
    /does not load environment files/
  );
});

test("root validation subprocess cannot load values from the root .env file", async () => {
  const workspaceRoot = await mkdtemp(path.join(os.tmpdir(), "cw-root-validation-env-"));
  const previous = process.exitCode;
  try {
    await writeFile(path.join(workspaceRoot, "package.json"), JSON.stringify({
      name: "root-validation-workspace", version: "1.0.0",
      creatorWorkspace: { contractVersion: 1, workspaces: [], applications: { roots: [] } }
    }));
    await writeFile(path.join(workspaceRoot, ".env"), "CW_RESULT_FILE=from-root-env.json\n");
    const validationStep = createValidationSteps({}, { outputDirectory: ".output" })[1];
    assert.equal(validationStep.environment.CW_SKIP_DEFAULT_ENV_FILE, "1");
    await runCli(["validate", "workspaces", "--output-dir", ".output"], {
      cwd: workspaceRoot,
      environment: validationStep.environment
    });
    await assert.rejects(readFile(path.join(workspaceRoot, "from-root-env.json")), { code: "ENOENT" });
  } finally {
    process.exitCode = previous;
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

test("workspace validation runs only root tests and platform workspace validation", () => {
  const steps = createValidationSteps({
    PATH: "/bin",
    HOME: "/home/test",
    CLOUDFLARE_API_TOKEN: "must-not-reach-validation",
    CW_EXECUTION_PROFILE: "production"
  }, { outputDirectory: ".output" });
  assert.equal(steps.length, 2);
  assert.deepEqual(steps.map(step => step.id), ["root-tests", "workspace-validation"]);
  assert.deepEqual(steps[0].args, ["test"]);
  assert.equal(steps[0].environment.NODE_ENV, "test");
  assert.equal(steps[0].environment.CW_SKIP_DEFAULT_ENV_FILE, undefined);
  assert.equal(steps[0].environment.CLOUDFLARE_API_TOKEN, undefined);
  assert.equal(steps[0].environment.CW_EXECUTION_PROFILE, undefined);
  assert.deepEqual(steps[1].args, ["run", "cw", "--", "validate", "workspaces", "--output-dir", ".output"]);
  assert.equal(steps[1].observability, true);
  assert.equal(steps[1].environment.CLOUDFLARE_API_TOKEN, undefined);

  const windows = createValidationSteps({}, { outputDirectory: ".output", platform: "win32" });
  assert.equal(windows[0].command, "npm.cmd");
  assert.equal(windows[0].shell, true);
  assert.equal(windows[1].command, "npm.cmd");
  assert.equal(windows[1].shell, true);
});

test("shared deployment shortcut configures each application through --app", () => {
  const environment = { SOURCE_COMMIT: "abc123", CLOUDFLARE_API_TOKEN: "deployment-secret" };
  const options = { envFileIfPresent: ".env.preview", outputDirectory: ".output" };
  for (const app of ["idea-garden", "identity-hub"]) {
    const step = createDeploymentStep(environment, { ...options, app });
    assert.equal(step.command, process.execPath);
    assert.deepEqual(step.args, ["node_modules/@creator-workspace/platform-cli/bin/cw.mjs", "workflow", "deploy", "--app", app, "--profile", "preview", "--env-file-if-present", ".env.preview", "--output-dir", ".output"]);
    assert.equal(step.environment.SOURCE_COMMIT, "abc123");
    assert.equal(step.environment.CW_OUTPUT_DIR, ".output");
    assert.equal(step.observability, true);
    assert.ok(createDeploymentStep(environment, { ...options, app, dryRun: true }).args.includes("--dry-run"));
  }
  assert.throws(() => createDeploymentStep(environment, options), /supported --app/);
});

test("shortcut options support package defaults and command-line overrides", () => {
  assert.deepEqual(
    parseShortcutOptions(
      ["--env-file-if-present", ".env.preview", "--output-dir", ".output", "--dry-run"],
      { allowDryRun: true }
    ),
    {
      outputDirectory: ".output",
      envFile: undefined, envFileIfPresent: ".env.preview",
      app: undefined,
      dryRun: true
    }
  );
  assert.deepEqual(
    parseShortcutOptions([
      "--env-file-if-present", ".env.preview",
      "--output-dir", ".output",
      "--output-dir", ".output/custom"
    ]),
    {
      outputDirectory: ".output/custom",
      envFile: undefined, envFileIfPresent: ".env.preview",
      app: undefined,
      dryRun: false
    }
  );
  assert.throws(() => parseShortcutOptions(["--dry-run"]), /Unknown shortcut option/);
  assert.throws(() => parseShortcutOptions(["--env-file", ".env", "--env-file-if-present", ".env.preview"]), /either --env-file or --env-file-if-present/);
  assert.throws(() => parseShortcutOptions(["--output-dir"]), /requires a value/);
  assert.deepEqual(parseShortcutOptions(["--app", "idea-garden", "--env-file-if-present", ".env.preview"], { requireApp: true }), { outputDirectory: ".output", envFile: undefined, envFileIfPresent: ".env.preview", app: "idea-garden", dryRun: false });
});

test("test subprocess environments are allowlisted", () => {
  const safe = createTestEnvironment({
    PATH: "/bin",
    HOME: "/home/test",
    NODE_ENV: "production",
    SUPABASE_SERVICE_ROLE_KEY: "secret",
    DATABASE_URL: "postgresql://user:password@host/db"
  });
  assert.equal(safe.PATH, "/bin");
  assert.equal(safe.NODE_ENV, "test");
  assert.equal(safe.SUPABASE_SERVICE_ROLE_KEY, undefined);
  assert.equal(safe.DATABASE_URL, undefined);
});

test("runner records redacted step output and inspects only new CLI observability runs", async () => {
  const workspaceRoot = await mkdtemp(path.join(os.tmpdir(), "cw-runner-success-"));
  const printed = [];
  try {
    const outputRoot = path.join(workspaceRoot, ".output");
    const previousRun = path.join(outputRoot, "runs", "old-run");
    await mkdir(previousRun, { recursive: true });
    const result = await runSteps({
      name: "test-runner",
      workspaceRoot,
      outputDirectory: ".output",
      environment: { API_TOKEN: "sensitive-value" },
      steps: [
        { label: "Root test", command: "npm", args: ["test"], environment: { API_TOKEN: "sensitive-value" } },
        { label: "CLI validation", command: "cw", args: ["validate", "packages"], observability: true }
      ],
      execute: async command => {
        if (command === "npm") {
          return {
            status: 0,
            stdout: "API_TOKEN=sensitive-value\\nroot tests passed\\n",
            stderr: ""
          };
        }
        const run = path.join(outputRoot, "runs", "new-run");
        await mkdir(path.join(run, "command"), { recursive: true });
        await mkdir(path.join(run, "operations", "op-1"), { recursive: true });
        await writeFile(
          path.join(run, "manifest.json"),
          JSON.stringify({ status: "success", command: "validate packages" })
        );
        await writeFile(path.join(run, "command", "result.json"), "{}");
        await writeFile(path.join(run, "command", "stdout.log"), "redacted CLI output\n");
        await writeFile(path.join(run, "command", "stderr.log"), "");
        await writeFile(path.join(run, "events.jsonl"), "{}\n");
        await writeFile(path.join(run, "operations", "op-1", "result.json"), "{}");
        return { status: 0, stdout: "raw CLI secret should not be persisted", stderr: "" };
      },
      write: (_stream, value) => printed.push(value)
    });
    assert.equal(result.success, true);
    assert.deepEqual(result.summary.observabilityRuns, [".output/runs/new-run"]);
    const summaryPath = path.join(workspaceRoot, ".output", "workspace-runs");
    const runFolder = (await readdir(summaryPath))[0];
    const summaryFile = path.join(summaryPath, runFolder, "summary.json");
    const summaryText = await readFile(summaryFile, "utf8");
    assert.ok(!summaryText.includes("sensitive-value"));
    assert.ok(!summaryText.includes("raw CLI secret"));
    assert.ok(summaryText.includes(".output/runs/new-run/command/result.json"));
    const rootLog = await readFile(path.join(summaryPath, runFolder, "steps", "01.stdout.log"), "utf8");
    assert.ok(!rootLog.includes("sensitive-value"));
    assert.ok(rootLog.includes("[redacted]"));
    assert.ok(printed.join("").includes("Observability run: .output/runs/new-run"));
    assert.ok(printed.join("").includes(".output/runs/new-run/command/result.json"));
    assert.ok(printed.join("").includes("events.jsonl"));
    assert.ok(!printed.join("").includes("operations/op-1/result.json"));
  } finally {
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

test("runner stops after the first failed step and preserves a useful output tail", async () => {
  const workspaceRoot = await mkdtemp(path.join(os.tmpdir(), "cw-runner-failure-"));
  const printed = [];
  let calls = 0;
  try {
    const result = await runSteps({
      name: "test-failure",
      workspaceRoot,
      outputDirectory: ".output",
      steps: [
        { label: "First step", command: "npm", args: ["test"] },
        { label: "Must not run", command: "cw", args: ["validate", "packages"] }
      ],
      execute: async () => {
        calls += 1;
        return { status: 2, stdout: "last useful line\n", stderr: "check failed\n" };
      },
      write: (_stream, value) => printed.push(value)
    });
    assert.equal(result.success, false);
    assert.equal(calls, 1);
    assert.equal(result.summary.steps.length, 1);
    assert.equal(result.summary.steps[0].status, "failed");
    assert.match(result.summary.steps[0].failureTail, /check failed/);
    assert.ok(printed.join("").includes("stopped after the first failed step"));
  } finally {
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

test("runner rejects unsafe output paths and symlinked output roots", async () => {
  const workspaceRoot = await mkdtemp(path.join(os.tmpdir(), "cw-runner-path-"));
  const outside = await mkdtemp(path.join(os.tmpdir(), "cw-runner-outside-"));
  try {
    await assert.rejects(runSteps({
      name: "unsafe",
      workspaceRoot,
      outputDirectory: "../outside",
      steps: []
    }), /unsafe path segment/);
    await symlink(outside, path.join(workspaceRoot, ".output"), "dir");
    await assert.rejects(runSteps({
      name: "symlink",
      workspaceRoot,
      outputDirectory: ".output",
      steps: []
    }), /symbolic links/);
  } finally {
    await rm(workspaceRoot, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});

test("Preview environment template and ignore rules agree", async () => {
  const sample = await read(".env.sample");
  const ignore = (await read(".gitignore")).split(/\r?\n/).filter(Boolean);
  assert.match(sample, /^# Copy this file to \.env\.preview/m);
  assert.match(sample, /^# Keep \.env\.preview untracked\./m);
  assert.match(sample, /^CW_OUTPUT_DIR=\.output$/m);
  const requiredIgnores = [
    "node_modules/", "dist/", ".wrangler/", ".dev.vars", ".env", ".env.*",
    "!.env.sample", ".creator-workspace/", ".output/"
  ];
  for (const required of requiredIgnores) {
    assert.ok(ignore.includes(required), "missing ignore rule: " + required);
  }
});
