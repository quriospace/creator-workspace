import { createHash, randomUUID } from "node:crypto";
import { createPlatformEventBus } from "@creator-workspace/platform-foundation";
import { createFilesystemOutputStore } from "./filesystem-store.mjs";
import { createPlatformRedactor } from "./redaction.mjs";

function safeSegment(value) {
  const input = String(value);
  const slug = input.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "item";
  const digest = createHash("sha256").update(input).digest("hex").slice(0, 8);
  return slug + "-" + digest;
}

function serialize(value, redactor) {
  return JSON.stringify(redactor.value(value), null, 2) + "\n";
}

/**
 * Own one optional command run: event-bus lifecycle, durable event/output capture,
 * structured results, generated artifacts and a final run manifest.
 */
export async function createPlatformObservability({
  workspaceRoot = process.cwd(),
  outputDirectory = ".output",
  command,
  metadata = {},
  environment = process.env,
  runId = randomUUID(),
  runPath: attachedRunPath,
  attach = false,
  store,
  events
} = {}) {
  if (typeof command !== "string" || !command.trim()) throw new TypeError("A command name is required.");
  if (typeof runId !== "string" || !/^[a-zA-Z0-9-]+$/.test(runId)) throw new TypeError("Run ID must contain only letters, numbers and hyphens.");
  const outputStore = store || await createFilesystemOutputStore({ workspaceRoot, outputDirectory });
  if (!outputStore || typeof outputStore.writeFile !== "function") {
    throw new TypeError("Output store must implement writeFile(relativePath, content, options).");
  }

  const bus = events || createPlatformEventBus();
  const ownsBus = !events;
  const redactor = createPlatformRedactor(environment);
  const redact = redactor.text;
  const startedAt = new Date().toISOString();
  const runName = startedAt.replace(/[:.]/g, "-") + "-" + runId;
  const runPath = attach ? attachedRunPath : "runs/" + runName;
  if (attach && (typeof runPath !== "string" || !/^runs\/[a-zA-Z0-9-]+$/.test(runPath))) {
    throw new TypeError("Attached observability run path is invalid.");
  }
  const tasks = new Map();
  const artifacts = [];
  const storageErrors = [];
  let eventCount = 0;
  let finalized = false;
  let closed = false;

  async function persist(relativePath, content, options) {
    try {
      await outputStore.writeFile(runPath + "/" + relativePath, content, options);
      return true;
    } catch (error) {
      storageErrors.push(redact(error?.message || error));
      return false;
    }
  }

  function updateTask(event) {
    const taskId = event.taskId || (event.operationId ? "operation-" + event.operationId : null);
    if (!taskId) return;
    let task = tasks.get(taskId);
    if (!task) {
      task = {
        taskId, parentTaskId: event.parentTaskId || null, source: event.source,
        name: event.data?.name || event.data?.operation || event.data?.checkId || null,
        status: "running", startedAt: event.timestamp, completedAt: null, outputs: []
      };
      tasks.set(taskId, task);
    }
    if (event.type === "task.started") {
      if (event.data?.name) task.name = event.data.name;
      task.details = redactor.value(event.data || {});
    }
    if (["task.completed", "operation.completed", "validation.check.completed"].includes(event.type)) {
      task.status = event.data?.status || "success";
      task.completedAt = event.timestamp;
    } else if (["task.failed", "operation.failed", "validation.check.failed"].includes(event.type)) {
      task.status = "failure"; task.completedAt = event.timestamp;
      task.diagnostic = redact(event.data?.message || event.data?.diagnostic || "Task failed.");
      if (event.data?.failureTail) task.failureTail = redact(event.data.failureTail);
    } else if (["task.skipped", "validation.check.skipped"].includes(event.type)) {
      task.status = "skipped"; task.completedAt = event.timestamp;
      task.diagnostic = redact(event.data?.reason || "");
    }
    if (task.completedAt && task.startedAt) {
      task.durationMs = Date.parse(task.completedAt) - Date.parse(task.startedAt);
    }
    if (event.type?.endsWith(".output") && typeof event.data?.chunk === "string") {
      const stream = event.data.stream === "stderr" ? "stderr" : "stdout";
      const relativePath = "tasks/" + safeSegment(taskId) + "/" + stream + ".log";
      if (!task.outputs.some(output => output.stream === stream)) task.outputs.push({ stream, path: relativePath });
    }
  }

  async function refreshPersistedEvents() {
    if (typeof outputStore.readFile !== "function") return;
    try {
      const content = await outputStore.readFile(runPath + "/events.jsonl");
      const persisted = content.split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
      eventCount = persisted.length;
      for (const event of persisted) {
        updateTask(event);
      }
    } catch (error) {
      storageErrors.push(redact("Could not read the persisted event stream: " + (error?.message || error)));
    }
  }

  const eventHistory = [];
  let terminalRecoveryRequired = false;

  const unsubscribe = bus.subscribe(async event => {
    const safeEvent = redactor.value(event);
    if (event.type?.endsWith(".output") && typeof event.data?.chunk === "string") {
      const chunk = redact(event.data.chunk);
      safeEvent.data.chunkBytes = Buffer.byteLength(chunk);
      safeEvent.data.truncated = chunk.length > 2048;
      safeEvent.data.chunk = chunk.length > 2048 ? chunk.slice(0, 2048) + " [truncated]" : chunk;
    }
    updateTask(event);
    const terminal = event.type === "command.completed" || event.type === "command.failed";
    const serialized = JSON.stringify(safeEvent) + "\n";

    if (terminal && terminalRecoveryRequired) {
      eventHistory.push(safeEvent);
      const existingStream = typeof outputStore.readFile === "function"
        ? await outputStore.readFile(runPath + "/events.jsonl").catch(() => "")
        : eventHistory.slice(0, -1).map(item => JSON.stringify(item)).join("\n") + (eventHistory.length > 1 ? "\n" : "");
      const completeStream = existingStream + serialized;
      const eventWritten = await persist("events.jsonl", completeStream);
      if (eventWritten) eventCount = eventHistory.length;
      terminalRecoveryRequired = false;
      return;
    }

    if (terminal && event.type === "command.completed") {
      const eventWritten = await persist("events.jsonl", serialized, { append: true });
      if (!eventWritten) {
        terminalRecoveryRequired = true;
        const error = new Error("Terminal command event could not be persisted to the primary event stream.");
        error.code = "COMMAND_EVENT_STREAM_PERSISTENCE_FAILED";
        throw error;
      }
      eventHistory.push(safeEvent);
      eventCount += 1;
      return;
    }

    eventHistory.push(safeEvent);
    const eventWritten = await persist("events.jsonl", serialized, { append: true });
    if (eventWritten) eventCount += 1;

    if (event.type.endsWith(".output") && typeof event.data?.chunk === "string") {
      const taskId = event.taskId || (event.operationId ? "operation-" + event.operationId : null);
      if (taskId) {
        const stream = event.data.stream === "stderr" ? "stderr" : "stdout";
        await persist("tasks/" + safeSegment(taskId) + "/" + stream + ".log", redact(event.data.chunk), { append: true });
      }
    }
  });;

  const initialManifest = {
    schemaVersion: 2,
    runId,
    command: command.trim(),
    metadata: redactor.value(metadata),
    startedAt,
    status: "running",
    tasks: []
  };
  if (!attach) {
    await persist("manifest.json", serialize(initialManifest, redactor));
    await persist("result.json", serialize({ command: command.trim(), status: "running" }, redactor));
    await bus.publish({
      type: "command.started",
      source: "platform-observability",
      correlationId: runId,
      data: { command: command.trim(), runId, metadata: initialManifest.metadata }
    });
  }

  async function writeResult(relativePath, result) {
    try {
      return await persist(relativePath, serialize(result, redactor));
    } catch (error) {
      storageErrors.push(redact(error?.message || error));
      return false;
    }
  }

  return Object.freeze({
    events: bus,
    runId,
    runPath,
    get directory() {
      return outputStore.root ? outputStore.root + "/" + runPath : runPath;
    },
    get storageErrors() {
      return Object.freeze([...storageErrors]);
    },
    async writeCommandResult(result) {
      return writeResult("result.json", result);
    },
    async writeTaskResult(taskId, result) {
      if (typeof taskId !== "string" || !taskId) throw new TypeError("Task result requires a task ID.");
      const record = tasks.get(taskId) || {
        taskId, parentTaskId: null, source: "platform-observability",
        name: result?.name || taskId, status: "running",
        startedAt: new Date().toISOString(), completedAt: null, outputs: []
      };
      if (result?.status) record.status = result.status;
      if (result?.diagnostic) record.diagnostic = redact(result.diagnostic);
      record.completedAt = new Date().toISOString();
      tasks.set(taskId, record);
      return true;
    },
    async writeArtifact({ path, content, taskId = null, mediaType = null } = {}) {
      if (typeof content !== "string" && !(content instanceof Uint8Array)) {
        throw new TypeError("Artifact content must be a string or Uint8Array.");
      }
      if (typeof path !== "string" || !path.trim()) throw new TypeError("Artifact path is required.");
      const artifactPath = path.replaceAll("\\", "/");
      if (artifactPath.startsWith("/") || /^[a-zA-Z]:/.test(artifactPath)) {
        throw new Error("Artifact path must be relative.");
      }
      const segments = artifactPath.split("/");
      if (segments.some(segment => !segment || segment === "." || segment === "..")) {
        throw new Error("Artifact path contains an unsafe segment.");
      }
      const prefix = taskId ? "tasks/" + safeSegment(taskId) + "/artifacts" : "artifacts";
      const relativePath = prefix + "/" + segments.join("/");
      const written = await persist(relativePath, content);
      if (written) {
        artifacts.push({
          path: relativePath,
          mediaType,
          taskId,
          size: typeof content === "string" ? Buffer.byteLength(content) : content.byteLength
        });
      }
      return written;
    },
    async finalize({ status = "success", result, error } = {}) {
      if (finalized) return false;
      if (!["success", "failure", "cancelled"].includes(status)) throw new TypeError("Run status must be success, failure or cancelled.");
      await writeResult("result.json", result ?? { command: command.trim(), status });
      if (attach) return storageErrors.length === 0;
      await refreshPersistedEvents();
      let finalStatus = storageErrors.length ? "failure" : status;
      const completedAt = new Date().toISOString();
      const createManifest = (count = eventCount + 1) => ({
        schemaVersion: 2,
        runId,
        command: command.trim(),
        metadata: redactor.value(metadata),
        startedAt,
        completedAt,
        durationMs: Date.parse(completedAt) - Date.parse(startedAt),
        status: finalStatus,
        eventCount: count,
        tasks: [...tasks.values()].map(record => redactor.value(record)),
        artifacts: redactor.value(artifacts),
        storageErrors: [...storageErrors]
      });
      for (const task of tasks.values()) {
        await persist("tasks/" + safeSegment(task.taskId) + "/task.json", serialize(task, redactor));
      }
      let manifestWritten = await persist("manifest.json", serialize(createManifest(), redactor));
      if (!manifestWritten) {
        finalStatus = "failure";
        manifestWritten = await persist("manifest.json", serialize(createManifest(), redactor));
      }

      const manifestStatus = finalStatus;
      const storageErrorCount = storageErrors.length;
      const terminalEvent = finalStatus === "success" ? "command.completed" : "command.failed";
      try {
        await bus.publish({
          type: terminalEvent,
          source: "platform-observability",
          correlationId: runId,
          data: {
            command: command.trim(),
            runId,
            status: finalStatus,
            ...(error
              ? { message: redact(error?.message || error) }
              : finalStatus === "failure"
                ? { message: "Required command diagnostics could not be persisted." }
                : {})
          }
        });
      } catch (publishError) {
        if (publishError?.code !== "COMMAND_EVENT_STREAM_PERSISTENCE_FAILED" || finalStatus !== "success") {
          throw publishError;
        }
        finalStatus = "failure";
        await bus.publish({
          type: "command.failed",
          source: "platform-observability",
          correlationId: runId,
          data: {
            command: command.trim(),
            runId,
            status: "failure",
            message: "Required command diagnostics could not be persisted."
          }
        });
      }

      if (finalStatus !== manifestStatus || storageErrors.length !== storageErrorCount) {
        const rewritten = await persist("manifest.json", serialize(createManifest(eventCount), redactor));
        if (!rewritten) {
          finalStatus = "failure";
          await persist("manifest.json", serialize(createManifest(eventCount), redactor));
        }
      }
      finalized = true;
      return finalStatus === "success" && manifestWritten && storageErrors.length === 0;
    },
    async close() {
      if (closed) return;
      closed = true;
      unsubscribe();
      if (ownsBus && !bus.closed) bus.close();
    }
  });
}
