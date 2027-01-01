import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runSteps } from "../src/command-sequence.mjs";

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
