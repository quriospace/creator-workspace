import assert from "node:assert/strict";
import test from "node:test";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createPlatformObservability, cleanCommandArtifacts } from "../src/index.mjs";
import { createPlatformTask } from "@creator-workspace/platform-foundation";
import * as observabilityApi from "../src/index.mjs";
import { verifyDiagnostics } from "../src/diagnostics.mjs";

test("filesystem store remains an internal implementation detail", () => {
  assert.equal("createFilesystemOutputStore" in observabilityApi, false);
});

test("persists task-scoped output, one run result and a task-first manifest", async () => {
  const workspaceRoot = await mkdtemp(path.join(os.tmpdir(), "cw-observability-"));
  const run = await createPlatformObservability({
    workspaceRoot,
    outputDirectory: ".output",
    command: "workflow deploy",
    runId: "run-123",
    metadata: { applicationId: "idea-garden" }
  });

  try {
    await run.events.publish({
      type: "operation.started",
      source: "platform-build",
      operationId: "operation-123",
      data: { operation: "build", applicationId: "idea-garden" }
    });
    await run.events.publish({
      type: "operation.output",
      source: "platform-build",
      operationId: "operation-123",
      data: { operation: "build", stream: "stdout", chunk: "build complete\n" }
    });
    await run.events.publish({
      type: "operation.completed",
      source: "platform-build",
      operationId: "operation-123",
      data: { operation: "build", status: "success" }
    });
    await run.writeTaskResult("operation-operation-123", { operation: "build", status: "success" });
    await run.writeArtifact({ path: "bundle/report.json", content: "{\"ok\":true}", taskId: "operation-operation-123" });
    await run.finalize({ status: "success", result: { status: "success" } });

    const manifest = JSON.parse(await readFile(path.join(run.directory, "manifest.json"), "utf8"));
    const commandResult = JSON.parse(await readFile(path.join(run.directory, "result.json"), "utf8"));
    assert.equal(manifest.status, "success");
    assert.deepEqual(manifest.storageErrors, []);
    assert.equal(manifest.eventCount, 5);
    assert.equal(manifest.tasks.length, 1);
    assert.equal(manifest.tasks[0].status, "success");
    assert.equal(manifest.tasks[0].name, "build");
    assert.equal(manifest.tasks[0].outputs[0].path.startsWith("tasks/"), true);
    const taskDirectory = path.dirname(manifest.tasks[0].outputs[0].path);
    const taskFile = JSON.parse(await readFile(path.join(run.directory, taskDirectory, "task.json"), "utf8"));
    assert.equal(taskFile.taskId, manifest.tasks[0].taskId);
    assert.equal(manifest.artifacts.length, 1);
    assert.deepEqual(commandResult, { status: "success" });
    assert.match(await readFile(path.join(run.directory, manifest.tasks[0].outputs[0].path), "utf8"), /build complete/);
    assert.equal("operations" in manifest, false);
    assert.equal((await readdir(path.join(run.directory, "tasks"))).length, 1);
    const inventory = await verifyDiagnostics(path.join(workspaceRoot, ".output"));
    assert.equal(inventory.runCount, 1);
    assert.equal((await readFile(path.join(run.directory, "events.jsonl"), "utf8")).trim().split("\n").length, 5);
  } finally {
    await run.close();
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

test("redacts environment secrets and sensitive fields before persistence", async () => {
  const files = new Map();
  const run = await createPlatformObservability({
    command: "deploy",
    runId: "redact-123",
    environment: { CLOUDFLARE_API_TOKEN: "top-secret-token-value" },
    store: {
      async writeFile(file, content, { append = false } = {}) {
        files.set(file, (append ? files.get(file) || "" : "") + content);
      }
    }
  });
  try {
    await run.events.publish({
      type: "operation.output",
      source: "provider",
      operationId: "deploy-1",
      data: { stream: "stdout", chunk: "token=top-secret-token-value" }
    });
    await run.events.publish({
      type: "operation.completed",
      source: "provider",
      operationId: "deploy-1",
      data: { secret: "should-not-persist", status: "success" }
    });
    await run.finalize({ status: "success" });
    const output = [...files.values()].join("\n");
    assert.doesNotMatch(output, /top-secret-token-value|should-not-persist/);
    assert.match(output, /\[redacted\]/);
  } finally {
    await run.close();
  }
});

test("storage failures preserve event delivery but fail finalization and the run manifest", async () => {
  const files = new Map();
  let failEvents = true;
  const run = await createPlatformObservability({
    command: "test", runId: "storage-error-123",
    store: { async writeFile(file, content, { append = false } = {}) {
      if (failEvents && file.endsWith("events.jsonl")) throw new Error("event stream unavailable");
      files.set(file, (append ? files.get(file) || "" : "") + content);
    } }
  });
  try {
    await assert.doesNotReject(run.events.publish({ type: "operation.output", source: "test", operationId: "test-1", data: { stream: "stderr", chunk: "diagnostic" } }));
    failEvents = false;
    assert.equal(await run.finalize({ status: "success" }), false);
    assert.ok(run.storageErrors.some(error => /event stream unavailable/.test(error)));
    const manifest = JSON.parse(files.get(run.runPath + "/manifest.json"));
    assert.equal(manifest.status, "failure");
    assert.ok(manifest.storageErrors.some(error => /event stream unavailable/.test(error)));
    const persistedEvents = (files.get(run.runPath + "/events.jsonl") || "").trim().split("\n").filter(Boolean);
    assert.equal(manifest.eventCount, persistedEvents.length);
    assert.equal(manifest.eventCount, 1);
  } finally { await run.close(); }
});



test("duplicate terminal event-stream write failure produces a failed manifest and fails verification", async () => {
  const workspaceRoot = await mkdtemp(path.join(os.tmpdir(), "cw-terminal-stream-error-"));
  const outputRoot = path.join(workspaceRoot, ".output");
  let failedDuplicateWrite = false;
  const run = await createPlatformObservability({
    workspaceRoot,
    outputDirectory: ".output",
    command: "test",
    runId: "terminal-duplicate-error-123",
    store: {
      root: outputRoot,
      async writeFile(relativePath, content, { append = false } = {}) {
        if (!failedDuplicateWrite &&
            relativePath.endsWith("/events.jsonl") &&
            append && content.includes('"type":"command.completed"')) {
          failedDuplicateWrite = true;
          throw new Error("duplicate event stream unavailable");
        }
        const target = path.join(outputRoot, relativePath);
        await mkdir(path.dirname(target), { recursive: true });
        const previous = append ? await readFile(target, "utf8").catch(() => "") : "";
        await writeFile(target, previous + content);
      }
    }
  });

  try {
    assert.equal(await run.finalize({ status: "success" }), false);
    assert.equal(failedDuplicateWrite, true);
    const manifest = JSON.parse(await readFile(path.join(run.directory, "manifest.json"), "utf8"));
    assert.equal(manifest.status, "failure");
    assert.ok(manifest.storageErrors.some(message => /duplicate event stream unavailable/.test(message)));

    for (const file of ["events.jsonl"]) {
      const events = (await readFile(path.join(run.directory, file), "utf8"))
        .trim().split("\n").map(line => JSON.parse(line));
      const terminal = events.filter(event =>
        event.type === "command.completed" || event.type === "command.failed"
      );
      assert.equal(terminal.length, 1);
      assert.equal(terminal[0].type, "command.failed");
      assert.equal(terminal[0].data.status, "failure");
    }
    await assert.rejects(verifyDiagnostics(outputRoot), /reports storage errors/);
  } finally {
    await run.close();
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

test("uses concise readable package identifiers in observability paths", async () => {
  const files = new Map();
  const run = await createPlatformObservability({
    command: "validate packages",
    runId: "short-names-123",
    store: { async writeFile(file, content, { append = false } = {}) {
      files.set(file, (append ? files.get(file) || "" : "") + content);
    } }
  });
  try {
    const task = createPlatformTask({ events: run.events, taskId: "package-validation-123", source: "test" });
    await task.start({ name: "Validate package" });
    await task.complete({ status: "passed" });
    await run.finalize({ status: "success" });
    const manifest = JSON.parse(files.get(run.runPath + "/manifest.json"));
    assert.equal(manifest.tasks.length, 1);
    assert.equal(manifest.tasks[0].taskId, "package-validation-123");
    assert.equal("operations" in manifest, false);
    assert.ok([...files.keys()].every(file => !file.includes("operations/") && !file.includes("command/")));
  } finally { await run.close(); }
});


test("task results cannot create records without a task lifecycle", async () => {
  const files = new Map();
  const run = await createPlatformObservability({
    command: "workflow deploy",
    runId: "known-task-required-123",
    store: {
      async writeFile(file, content, { append = false } = {}) {
        files.set(file, (append ? files.get(file) || "" : "") + content);
      }
    }
  });
  try {
    await assert.rejects(
      run.writeTaskResult("operation-without-task", { status: "success" }),
      /unknown task operation-without-task/
    );
    await run.finalize({ status: "success" });
    const manifest = JSON.parse(files.get(run.runPath + "/manifest.json"));
    assert.deepEqual(manifest.tasks, []);
  } finally {
    await run.close();
  }
});


test("finalization publishes exactly one terminal command event", async () => { const files = new Map(); const run = await createPlatformObservability({ command: "test", runId: "one-terminal-123", store: { async writeFile(file, content, { append = false } = {}) { files.set(file, (append ? files.get(file) || "" : "") + content); } } }); try { await run.finalize({ status: "success" }); const events = files.get(run.runPath + "/events.jsonl").trim().split("\n").map(line => JSON.parse(line)); assert.equal(events.filter(event => event.type === "command.completed" || event.type === "command.failed").length, 1); const manifest = JSON.parse(files.get(run.runPath + "/manifest.json")); assert.equal(manifest.eventCount, events.length); } finally { await run.close(); } });


test("final manifest persistence failure publishes one failed terminal event", async () => {
  const files = new Map();
  let manifestWrites = 0;
  const run = await createPlatformObservability({
    command: "test",
    runId: "manifest-error-123",
    store: {
      async writeFile(file, content, { append = false } = {}) {
        if (file.endsWith("/manifest.json") && ++manifestWrites === 2) {
          throw new Error("manifest unavailable");
        }
        files.set(file, (append ? files.get(file) || "" : "") + content);
      }
    }
  });
  try {
    assert.equal(await run.finalize({ status: "success" }), false);
    const events = files.get(run.runPath + "/events.jsonl")
      .trim().split("\n").map(line => JSON.parse(line));
    const terminal = events.filter(event =>
      event.type === "command.completed" || event.type === "command.failed"
    );
    assert.equal(terminal.length, 1);
    assert.equal(terminal[0].type, "command.failed");
    assert.equal(terminal[0].data.status, "failure");
    const manifest = JSON.parse(files.get(run.runPath + "/manifest.json"));
    assert.equal(manifest.status, "failure");
    assert.match(manifest.storageErrors.join(" "), /manifest unavailable/);
  } finally {
    await run.close();
  }
});

test("cleans CW command artifacts without deleting application sources", async () => {
  const workspaceRoot = await mkdtemp(path.join(os.tmpdir(), "cw-observability-clean-"));
  try {
    await mkdir(path.join(workspaceRoot, ".output", "runs", "run-1"), { recursive: true });
    await writeFile(path.join(workspaceRoot, ".output", "runs", "run-1", "manifest.json"), "{}");
    await mkdir(path.join(workspaceRoot, "packages", "apps", "example", "src"), { recursive: true });
    await writeFile(path.join(workspaceRoot, "packages", "apps", "example", "src", "index.mjs"), "source");

    const removed = await cleanCommandArtifacts(workspaceRoot);
    assert.deepEqual(removed, [".output"]);
    assert.equal(await readFile(path.join(workspaceRoot, "packages", "apps", "example", "src", "index.mjs"), "utf8"), "source");
    assert.deepEqual(await cleanCommandArtifacts(workspaceRoot), []);
  } finally {
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});


test("attached subprocess managers append into the parent run and leave finalization to its owner", async () => {
  const workspaceRoot = await mkdtemp(path.join(os.tmpdir(), "cw-observability-attach-"));
  const parent = await createPlatformObservability({
    workspaceRoot, outputDirectory: ".output", command: "cw command run", runId: "shared-run-123"
  });
  const child = await createPlatformObservability({
    workspaceRoot, outputDirectory: ".output", command: "cw validate packages",
    runId: parent.runId, runPath: parent.runPath, attach: true
  });
  try {
    await parent.events.publish({
      type: "task.started", source: "platform-orchestration",
      taskId: parent.runId, data: { name: "command lifecycle" }
    });
    await child.events.publish({
      type: "operation.started", source: "platform-validation",
      operationId: "validation-1", data: { operation: "validate" }
    });
    await child.events.publish({
      type: "operation.completed", source: "platform-validation",
      operationId: "validation-1", data: { operation: "validate" }
    });
    assert.equal(await child.finalize({ status: "failure" }), true);
    await child.close();
    await parent.finalize({ status: "success" });
    const manifest = JSON.parse(await readFile(path.join(parent.directory, "manifest.json"), "utf8"));
    const events = (await readFile(path.join(parent.directory, "events.jsonl"), "utf8"))
      .trim().split("\n").map(line => JSON.parse(line));
    assert.equal(manifest.runId, "shared-run-123");
    assert.equal(manifest.eventCount, events.length);
    assert.equal(events.filter(event => event.type === "operation.completed").length, 1);
    assert.equal(manifest.tasks.find(task => task.taskId === "operation-validation-1").status, "success");
    assert.equal("operations" in manifest, false);
    assert.equal(manifest.tasks[0].taskId, parent.runId);
  } finally {
    await parent.close();
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

test("diagnostics verification supports the owning active run before finalization", async () => {
  const workspaceRoot = await mkdtemp(path.join(os.tmpdir(), "cw-observability-active-"));
  const run = await createPlatformObservability({
    workspaceRoot,
    outputDirectory: ".output",
    command: "command lifecycle",
    runId: "active-run-123"
  });
  try {
    const active = await verifyDiagnostics(path.join(workspaceRoot, ".output"), {
      allowActiveRunId: run.runId
    });
    assert.equal(active.runCount, 1);
    assert.equal(await run.finalize({ status: "success" }), true);
    const finalized = await verifyDiagnostics(path.join(workspaceRoot, ".output"));
    assert.equal(finalized.runCount, 1);
  } finally {
    await run.close();
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});
