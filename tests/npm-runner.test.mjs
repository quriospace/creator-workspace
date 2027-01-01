import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runNpmCommand } from "../scripts/npm-runner.mjs";

test("generic local runner standardizes any declared npm command result", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-local-runner-"));
  const resultFile = path.join(root, ".output", "result.json");
  let invocation;
  try {
    await writeFile(path.join(root, "package.json"), JSON.stringify({
      scripts: { test: "node --test", "custom:check": "node check.mjs" }
    }));
    const result = await runNpmCommand({
      command: "custom:check",
      cwd: root,
      resultFile,
      args: ["--verbose"],
      environment: { CI: "false" },
      execute(command, args, options) {
        invocation = { command, args, options };
        return { status: 0, signal: null };
      }
    });
    assert.equal(result.schemaVersion, 1);
    assert.equal(result.command, "npm run custom:check");
    assert.equal(result.status, "success");
    assert.equal(invocation.command, process.platform === "win32" ? "npm.cmd" : "npm");
    assert.deepEqual(invocation.args, ["run", "custom:check", "--", "--verbose"]);
    assert.equal(invocation.options.shell, false);
    assert.equal(invocation.options.env.CI, "true");
    assert.deepEqual(JSON.parse(await readFile(resultFile, "utf8")), result);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("generic local runner writes a failure envelope and preserves the process exit code", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-local-runner-"));
  const resultFile = path.join(root, ".output", "result.json");
  try {
    await writeFile(path.join(root, "package.json"), JSON.stringify({
      scripts: { test: "node --test" }
    }));
    const result = await runNpmCommand({
      command: "test",
      cwd: root,
      resultFile,
      execute: () => ({ status: 7, signal: null })
    });
    assert.equal(result.status, "failure");
    assert.equal(result.exitCode, 7);
    assert.deepEqual(JSON.parse(await readFile(resultFile, "utf8")), result);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("generic local runner rejects undeclared npm commands before spawning npm", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-local-runner-"));
  try {
    await writeFile(path.join(root, "package.json"), JSON.stringify({ scripts: {} }));
    await assert.rejects(runNpmCommand({
      command: "unknown",
      cwd: root,
      execute: () => assert.fail("undeclared script must not execute")
    }), /does not declare npm command/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
