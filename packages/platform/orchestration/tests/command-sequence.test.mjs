
import assert from "node:assert/strict";
import test from "node:test";
import { createPlatformEventBus } from "@creator-workspace/platform-foundation";
import { runSteps } from "../src/command-sequence.mjs";

test("command sequence publishes parent-child task events and delegates output capture", async () => {
  const events = createPlatformEventBus();
  const received = [];
  events.subscribe(event => received.push(event));
  const stdout = {}, stderr = {};
  let printed = "";
  let stepParentTaskId;
  const result = await runSteps({
    name: "deploy",
    events,
    steps: [{ id: "build", label: "Build application", command: "node" }],
    stdout, stderr,
    write(stream, value) { if (stream === stdout) printed += value; },
    execute: (command, args, options) => {
      stepParentTaskId = options.env.CW_PARENT_TASK_ID;
      return { status: 0, signal: null, stdout: "build output\n", stderr: "" };
    }
  });
  assert.equal(result.success, true);
  assert.equal(result.summary.steps[0].status, "passed");
  assert.equal(result.summaryFile, null);
  assert.match(printed, /deploy: SUCCESS/);
  const starts = received.filter(event => event.type === "task.started");
  assert.equal(starts.length, 2);
  assert.equal(starts[1].parentTaskId, starts[0].taskId);
  assert.equal(stepParentTaskId, starts[1].taskId);
  assert.ok(received.some(event => event.type === "task.output" && event.data.chunk === "build output\n"));
  assert.equal(received.at(-1).type, "task.completed");
});

test("command sequences block dependent tasks after preparation failure", async () => {
  const events = createPlatformEventBus();
  const received = [];
  events.subscribe(event => received.push(event));
  const calls = [];
  const result = await runSteps({
    name: "command-lifecycle",
    events,
    continueOnError: true,
    steps: [
      { id: "prepare", label: "Prepare", command: "node" },
      {
        id: "execute", label: "Execute", command: "node",
        skipIf: records => records.find(record => record.id === "prepare").status !== "passed"
          ? "Preparation failed." : null,
        skipStatus: "blocked"
      },
      {
        id: "diagnostics", label: "Diagnostics", command: "node",
        skipIf: records => records.find(record => record.id === "prepare").status !== "passed"
          ? "Preparation failed." : null,
        skipStatus: "blocked"
      }
    ],
    execute(command, args) {
      calls.push(args);
      return { status: 1, signal: null, stdout: "", stderr: "invalid command" };
    },
    stdout: {}, stderr: {}, write() {}
  });
  assert.deepEqual(calls, [[]]);
  assert.deepEqual(result.summary.steps.map(step => step.status), ["failed", "blocked", "blocked"]);
  assert.equal(received.filter(event => event.type === "task.skipped").length, 0);
  assert.equal(received.filter(event => event.type === "task.completed").length, 2);
  assert.equal(received.at(-1).type, "task.failed");
});

test("failed subprocess output is published without writing orchestration-owned files", async () => {
  const events = createPlatformEventBus();
  const received = [];
  events.subscribe(event => received.push(event));
  const result = await runSteps({
    name: "command-lifecycle",
    events,
    steps: [{ id: "execute", label: "Execute", command: "node" }],
    stdout: {}, stderr: {}, write() {},
    execute: () => ({
      status: 1, signal: null, stdout: "", stderr: "CLI failed before capture started."
    })
  });
  assert.equal(result.success, false);
  assert.equal(result.summary.steps[0].failureTail, "CLI failed before capture started.");
  assert.ok(received.some(event => event.type === "task.output" && event.data.stream === "stderr"));
  assert.equal(result.summaryFile, null);
});
