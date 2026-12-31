import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runCommand } from "../.github/actions/run-command/index.mjs";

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
    assert.equal(invocation.options.shell, undefined);
    assert.equal(invocation.options.env.CI, "true");
    assert.equal(JSON.parse(await readFile(resultFile, "utf8")).status, "success");
    const outputs = await readFile(outputFile, "utf8");
    assert.match(outputs, /prepare-outcome=success/);
    assert.match(outputs, /execute-outcome=success/);
    assert.match(outputs, /diagnostics-outcome=skipped/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("shared runner rejects undeclared npm scripts before invoking npm", async () => {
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
