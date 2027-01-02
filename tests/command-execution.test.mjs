import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runCommand } from "../.github/actions/run-command/index.mjs";

test("CW command adapter runs validate plan and renders lifecycle events", async () => {
  const root = path.resolve(import.meta.dirname, "..");
  const cliPath = path.join(root, "packages", "platform", "cli", "bin", "cw.mjs");
  const id = process.pid + "-" + Date.now();
  const resultFile = path.join(os.tmpdir(), "cw-plan-adapter-" + id + ".json");
  const outputDirectory = ".output/command-adapter-integration-" + id;
  let stdout = "";
  let stderr = "";
  try {
    const result = await runCommand({
      commandType: "cw",
      command: "cw validate plan --scope packages",
      cwd: root,
      cliPath,
      resultFile,
      environment: {
        PATH: process.env.PATH || "",
        ...(process.env.HOME ? { HOME: process.env.HOME } : {}),
        ...(process.env.TMPDIR ? { TMPDIR: process.env.TMPDIR } : {}),
        CI: "true",
        GITHUB_ACTIONS: "true",
        CW_RESULT_FILE: resultFile,
        CW_OUTPUT_DIR: outputDirectory
      },
      execute(command, args, options) {
        const child = spawnSync(command, args, {
          ...options,
          stdio: "pipe",
          encoding: "utf8",
          timeout: 120000
        });
        stdout = child.stdout || "";
        stderr = child.stderr || "";
        return { status: child.status, signal: child.signal, error: child.error };
      }
    });
    assert.equal(result.success, true, stderr);
    const envelope = JSON.parse(await readFile(resultFile, "utf8"));
    assert.equal(envelope.status, "success");
    assert.equal(envelope.data.status, "success");
    assert.match(stdout, /\[cw\] command\.completed/);
  } finally {
    await rm(path.join(root, outputDirectory), { recursive: true, force: true });
    await rm(resultFile, { force: true });
  }
});

test("shared runner invokes the declared npm script without a shell and records its result", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-command-runner-"));
  const resultFile = path.join(root, "result.json");
  const outputFile = path.join(root, "github-output");
  await writeFile(path.join(root, "package.json"), JSON.stringify({
    scripts: { validate: "node validate.mjs" }
  }));
  let invocation;
  try {
    const result = await runCommand({
      commandType: "npm",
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
    assert.equal(invocation.command, "npm");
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

test("shared runner rejects undeclared npm commands before invoking npm", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-command-runner-"));
  try {
    await writeFile(path.join(root, "package.json"), JSON.stringify({ scripts: { test: "node --test" } }));
    await assert.rejects(runCommand({
      commandType: "npm",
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

test("CW adapter rejects a stale success result when the CLI writes no new result", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-command-runner-stale-"));
  const resultFile = path.join(root, "result.json");
  const outputFile = path.join(root, "github-output");
  try {
    await writeFile(resultFile, JSON.stringify({
      schemaVersion: 1, command: "cw validate packages", status: "success",
      summary: ["stale success"],
      lifecycle: { prepare: "success", execute: "success", diagnostics: "success" }
    }));
    const result = await runCommand({
      commandType: "cw", command: "cw validate packages", cwd: root,
      cliPath: "/platform/cli/bin/cw.mjs", resultFile,
      environment: { GITHUB_OUTPUT: outputFile },
      execute: () => ({ status: 0 })
    });
    assert.equal(result.success, false);
    assert.equal(result.outcomes.execute, "failure");
    assert.match(await readFile(outputFile, "utf8"), /execute-outcome=failure/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("shared runner delegates CW commands to the platform CLI with the complete command text", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-command-runner-"));
  try {
    let invocation;
    const resultFile = path.join(root, "result.json");
    const outputFile = path.join(root, "github-output");
    const result = await runCommand({
      commandType: "cw",
      command: "cw validate packages --all",
      cwd: root,
      cliPath: "/platform/cli/bin/cw.mjs",
      resultFile,
      environment: { SOURCE_COMMIT: "revision", GITHUB_OUTPUT: outputFile },
      execute(command, args, options) {
        invocation = { command, args, options };
        writeFileSync(resultFile, JSON.stringify({
          schemaVersion: 1,
          command: "cw validate packages --all",
          status: "success",
          summary: ["cw validate packages --all completed with status success."],
          data: { status: "success" },
          lifecycle: { prepare: "success", execute: "success", diagnostics: "success" }
        }));
        return { status: 0 };
      }
    });
    assert.equal(result.success, true);
    assert.equal(invocation.args[0], "/platform/cli/bin/cw.mjs");
    assert.deepEqual(invocation.args.slice(1), [
      "command", "run", "--text", "cw validate packages --all"
    ]);
    assert.equal(invocation.options.env.SOURCE_COMMIT, "revision");
    assert.match(await readFile(outputFile, "utf8"), /execute-outcome=success/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});


test("npm adapter writes a failure envelope and reports the exit code to GitHub", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-command-runner-"));
  const resultFile = path.join(root, ".output", "result.json");
  const outputFile = path.join(root, "github-output");
  try {
    await writeFile(path.join(root, "package.json"), JSON.stringify({
      scripts: { validate: "node validate.mjs" }
    }));
    const result = await runCommand({
      commandType: "npm",
      command: "validate",
      cwd: root,
      resultFile,
      environment: { GITHUB_OUTPUT: outputFile },
      execute: () => ({ status: 7, signal: null })
    });
    assert.equal(result.success, false);
    assert.equal(result.exitCode, 7);
    assert.equal(JSON.parse(await readFile(resultFile, "utf8")).status, "failure");
    assert.match(await readFile(outputFile, "utf8"), /execute-outcome=failure/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("npm adapter rejects unsupported structured result statuses", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-command-runner-status-"));
  const resultFile = path.join(root, ".output", "result.json");
  try {
    await writeFile(path.join(root, "package.json"), JSON.stringify({
      scripts: { validate: "node validate.mjs" }
    }));
    for (const status of ["failure", "passed", "failed", "unknown", "", null]) {
      const result = await runCommand({
        commandType: "npm",
        command: "validate",
        cwd: root,
        resultFile,
        execute(command, args, options) {
          writeFileSync(options.env.CW_RESULT_FILE, JSON.stringify({ status }));
          return { status: 0, signal: null };
        }
      });
      assert.equal(result.success, false, "status " + JSON.stringify(status) + " must fail");
      assert.equal(result.status, "failure");
      assert.equal(JSON.parse(await readFile(resultFile, "utf8")).status, "failure");
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("npm adapter fails malformed structured results but allows scripts with no result file", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-command-runner-result-"));
  const resultFile = path.join(root, ".output", "result.json");
  try {
    await writeFile(path.join(root, "package.json"), JSON.stringify({
      scripts: { validate: "node validate.mjs" }
    }));
    const absent = await runCommand({
      commandType: "npm",
      command: "validate",
      cwd: root,
      resultFile,
      execute: () => ({ status: 0, signal: null })
    });
    assert.equal(absent.success, true);
    const malformed = await runCommand({
      commandType: "npm",
      command: "validate",
      cwd: root,
      resultFile,
      execute(command, args, options) {
        writeFileSync(options.env.CW_RESULT_FILE, "{ malformed");
        return { status: 0, signal: null };
      }
    });
    assert.equal(malformed.success, false);
    assert.match(malformed.resultError, /JSON|position|property/i);
    const statusless = await runCommand({
      commandType: "npm",
      command: "validate",
      cwd: root,
      resultFile,
      execute(command, args, options) {
        writeFileSync(options.env.CW_RESULT_FILE, JSON.stringify({ counts: { passed: 2 } }));
        return { status: 0, signal: null };
      }
    });
    assert.equal(statusless.success, false);
    assert.match(statusless.resultError, /with a status/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("npm adapter preserves validation counts and deployment URLs in its result envelope", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-command-runner-"));
  const resultFile = path.join(root, ".output", "result.json");
  try {
    await writeFile(path.join(root, "package.json"), JSON.stringify({
      scripts: { deploy: "node deploy.mjs" }
    }));
    const result = await runCommand({
      commandType: "npm",
      command: "deploy",
      cwd: root,
      resultFile,
      execute(command, args, options) {
        writeFileSync(options.env.CW_RESULT_FILE, JSON.stringify({
          status: "success",
          counts: { passed: 3, failed: 0, blocked: 1, skipped: 2 },
          deployment: { url: "https://example.workers.dev" },
          metadata: { url: "https://unrelated.example.test/" }
        }));
        return { status: 0, signal: null };
      }
    });
    assert.equal(result.success, true);
    assert.ok(result.summary.includes("Validation: 3 passed, 0 failed, 1 blocked, 2 skipped."));
    assert.ok(result.summary.includes("Deployment URL: https://example.workers.dev/"));
    assert.equal(result.summary.some(line => line.includes("unrelated.example.test")), false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
