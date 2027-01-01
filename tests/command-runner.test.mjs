import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runCommand } from "../.github/actions/run-command/index.mjs";
import { runSteps } from "../scripts/step-sequence-runner.mjs";

test("shared runner invokes the declared npm script without a shell and records its result", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-command-runner-"));
  const resultFile = path.join(root, "result.json");
  const outputFile = path.join(root, "github-output");
  await writeFile(path.join(root, "package.json"), JSON.stringify({
    scripts: { validate: "node scripts/validate.mjs" }
  }));
  let invocation;
  try {
    const result = await runCommand({
      commandType: "npm-script",
      command: "validate",
      cwd: root,
      resultFile,
      environment: { GITHUB_OUTPUT: outputFile, CI: "false" },
      execute(command, args, options) {
        invocation = { command, args, options };
        return { status: 0, signal: null };
      }
    });
    assert.equal(result.success, true);
    assert.equal(invocation.command, process.platform === "win32" ? "npm.cmd" : "npm");
    assert.deepEqual(invocation.args, ["run", "validate"]);
    assert.equal(invocation.options.shell, false);
    assert.equal(invocation.options.env.CI, "true");
    const commandResult = JSON.parse(await readFile(resultFile, "utf8"));
    assert.equal(commandResult.schemaVersion, 1);
    assert.equal(commandResult.command, "npm run validate");
    assert.equal(commandResult.status, "success");
    assert.deepEqual(commandResult.summary, ["npm run validate completed with status success."]);
    assert.equal(invocation.options.env.CW_RESULT_FILE, resultFile);
    const outputs = await readFile(outputFile, "utf8");
    assert.match(outputs, /prepare-outcome=success/);
    assert.match(outputs, /execute-outcome=success/);
    assert.match(outputs, /diagnostics-outcome=not-applicable/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("shared runner rejects undeclared npm scripts before invoking npm", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-command-runner-"));
  try {
    await writeFile(path.join(root, "package.json"), JSON.stringify({ scripts: { test: "node --test" } }));
    await assert.rejects(runCommand({
      commandType: "npm-script",
      command: "missing",
      cwd: root,
      resultFile: path.join(root, "result.json"),
      execute() {
        assert.fail("npm must not execute for an undeclared script");
      }
    }), /does not declare npm command/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("shared runner delegates CW commands to the platform CLI with the complete command text", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-command-runner-"));
  try {
    let invocation;
    const result = await runCommand({
      commandType: "cw",
      command: "cw validate packages --all",
      cwd: root,
      cliPath: "/platform/cli/bin/cw.mjs",
      resultFile: path.join(root, "result.json"),
      environment: { SOURCE_COMMIT: "revision" },
      execute(command, args, options) {
        invocation = { command, args, options };
        return { status: 0 };
      }
    });
    assert.equal(result.success, true);
    assert.equal(invocation.args[0], "/platform/cli/bin/cw.mjs");
    assert.deepEqual(invocation.args.slice(1), [
      "command", "run", "--text", "cw validate packages --all"
    ]);
    assert.equal(invocation.options.env.SOURCE_COMMIT, "revision");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("deployment runner prints operation failure diagnostics from observability events", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-deploy-runner-"));
  const runDirectory = path.join(root, ".output", "runs", "deployment-run");
  const stdout = {};
  const stderr = {};
  let capturedStdout = "";
  let capturedStderr = "";
  try {
    const result = await runSteps({
      name: "deploy-idea-garden",
      workspaceRoot: root,
      steps: [{ label: "Dry-run Idea Garden Preview deployment", command: "node", args: [], observability: true }],
      stdout,
      stderr,
      write(stream, value) {
        if (stream === stdout) capturedStdout += value;
        if (stream === stderr) capturedStderr += value;
      },
      async execute() {
        await mkdir(path.join(runDirectory, "command"), { recursive: true });
        await writeFile(path.join(runDirectory, "manifest.json"), JSON.stringify({ status: "failure", command: "workflow deploy" }));
        await writeFile(path.join(runDirectory, "command/stdout.log"), "npm notice\n");
        await writeFile(path.join(runDirectory, "command/stderr.log"), "");
        await writeFile(path.join(runDirectory, "events.jsonl"), JSON.stringify({
          type: "operation.failed",
          data: { message: "Wrangler dry-run failed: account identifier is missing." }
        }) + "\n");
        return { status: 1, signal: null, stdout: "", stderr: "" };
      }
    });
    assert.equal(result.success, false);
    assert.match(result.summary.steps[0].failureTail, /account identifier is missing/);
    assert.match(capturedStderr, /Wrangler dry-run failed: account identifier is missing/);
    assert.match(capturedStdout, /Observability run:/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
