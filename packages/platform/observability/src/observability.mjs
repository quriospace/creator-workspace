import { createHash, randomUUID } from "node:crypto";
import { createPlatformEventBus } from "@creator-workspace/platform-foundation";
import { createFilesystemOutputStore } from "./filesystem-store.mjs";

const SENSITIVE_KEY = /(secret|token|password|credential|authorization|cookie|private.?key|service.?role.?key|database.?url|api.?key)/i;
const SENSITIVE_ENVIRONMENT_KEY = /(secret|token|password|credential|private.?key|service.?role.?key|database.?url|api.?key)/i;

function safeSegment(value) {
  const input = String(value);
  const readable = input.replace(/^@[^/]+\//, "");
  const slug = readable.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "item";
  const digest = createHash("sha256").update(input).digest("hex").slice(0, 8);
  return slug + "-" + digest;
}

function createRedactor(environment) {
  const secrets = Object.entries(environment || {})
    .filter(([key, value]) => SENSITIVE_ENVIRONMENT_KEY.test(key) && typeof value === "string" && value.length > 0)
    .map(([, value]) => value)
    .sort((a, b) => b.length - a.length);

  return value => {
    let result = String(value)
      .replace(/(postgres(?:ql)?:\/\/)[^@\s]+@/gi, "$1[redacted]@")
      .replace(/(https?:\/\/)[^/@\s]+:[^/@\s]+@/gi, "$1[redacted]@")
      .replace(/\bBearer\s+[A-Za-z0-9._~+\/-]+=*/gi, "Bearer [redacted]")
      .replace(/((?:token|secret|password|authorization|api[_-]?key)\s*[:=]\s*)["']?[^\s"'&,;]+/gi, "$1[redacted]");
    for (const secret of secrets) result = result.split(secret).join("[redacted]");
    return result;
  };
}

function sanitize(value, redact, key = "") {
  if (SENSITIVE_KEY.test(key)) return "[redacted]";
  if (typeof value === "string") return redact(value);
  if (Array.isArray(value)) return value.map(item => sanitize(item, redact));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([name, child]) => [name, sanitize(child, redact, name)]));
  }
  return value;
}

function serialize(value, redact) {
  return JSON.stringify(sanitize(value, redact), null, 2) + "\n";
}

function operationKey(event) {
  if (event.operationId) return safeSegment(event.operationId);
  if (typeof event.data?.check === "string") return "checks/" + safeSegment(event.data.check);
  if (typeof event.data?.packageId === "string" && event.type.startsWith("validation.package.")) {
    return "packages/" + safeSegment(event.data.packageId);
  }
  return null;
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
  const redact = createRedactor(environment);
  const startedAt = new Date().toISOString();
  const runName = startedAt.replace(/[:.]/g, "-") + "-" + runId;
  const runPath = "runs/" + runName;
  const operations = new Map();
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

  function operationRecord(event, key) {
    let record = operations.get(key);
    if (!record) {
      record = {
        id: event.operationId || null,
        key,
        operation: event.data?.operation || event.data?.check || event.data?.packageId || null,
        source: event.source,
        status: "running",
        startedAt: event.timestamp,
        completedAt: null
      };
      operations.set(key, record);
    }
    if (event.type?.endsWith(".failed")) {
      record.status = "failure";
      record.completedAt = event.timestamp;
    } else if (event.type?.endsWith(".completed")) {
      record.status = "success";
      record.completedAt = event.timestamp;
    } else if (event.type?.endsWith(".skipped")) {
      record.status = "skipped";
      record.completedAt = event.timestamp;
    }
    return record;
  }

  const eventHistory = [];
  let terminalRecoveryRequired = false;

  const unsubscribe = bus.subscribe(async event => {
    const safeEvent = sanitize(event, redact);
    const terminal = event.type === "command.completed" || event.type === "command.failed";
    const serialized = JSON.stringify(safeEvent) + "\n";

    if (terminal && terminalRecoveryRequired) {
      eventHistory.push(safeEvent);
      const completeStream = eventHistory.map(item => JSON.stringify(item)).join("\n") + "\n";
      const eventWritten = await persist("events.jsonl", completeStream);
      await persist("command/events.jsonl", completeStream);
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
      const commandEventWritten = await persist("command/events.jsonl", serialized, { append: true });
      if (!commandEventWritten) {
        terminalRecoveryRequired = true;
        const error = new Error("Terminal command event could not be persisted to the command event stream.");
        error.code = "COMMAND_EVENT_STREAM_PERSISTENCE_FAILED";
        throw error;
      }
      eventHistory.push(safeEvent);
      eventCount += 1;
      return;
    }

    eventHistory.push(safeEvent);
    const eventWritten = await persist("events.jsonl", serialized, { append: true });
    await persist("command/events.jsonl", serialized, { append: true });
    if (eventWritten) eventCount += 1;

    const key = operationKey(event);
    if (key) {
      operationRecord(event, key);
      await persist("operations/" + key + "/events.jsonl", serialized, { append: true });
    }

    if (event.type.endsWith(".output") && typeof event.data?.chunk === "string") {
      const stream = event.data.stream === "stderr" ? "stderr" : "stdout";
      const chunk = redact(event.data.chunk);
      await persist("command/" + stream + ".log", chunk, { append: true });
      if (key) await persist("operations/" + key + "/" + stream + ".log", chunk, { append: true });
    }
  });;

  const initialManifest = {
    schemaVersion: 1,
    runId,
    command: command.trim(),
    metadata: sanitize(metadata, redact),
    startedAt,
    status: "running"
  };
  await persist("manifest.json", serialize(initialManifest, redact));
  await persist("command/stdout.log", "");
  await persist("command/stderr.log", "");
  await bus.publish({
    type: "command.started",
    source: "platform-observability",
    correlationId: runId,
    data: { command: command.trim(), runId, metadata: initialManifest.metadata }
  });

  async function writeResult(relativePath, result) {
    try {
      return await persist(relativePath, serialize(result, redact));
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
      return writeResult("command/result.json", result);
    },
    async writeOperationResult(operationId, result) {
      if (typeof operationId !== "string" || !operationId) throw new TypeError("Operation result requires an operation ID.");
      const key = safeSegment(operationId);
      const record = operationRecord({
        operationId,
        source: "platform-observability",
        timestamp: new Date().toISOString(),
        data: { operation: result?.operation || null }
      }, key);
      if (result?.status === "failure") {
        record.status = "failure";
        record.completedAt = new Date().toISOString();
      } else if (result?.status === "success") {
        record.status = "success";
        record.completedAt ||= new Date().toISOString();
      }
      return writeResult("operations/" + key + "/result.json", result);
    },
    async writeArtifact({ path, content, operationId = null, mediaType = null } = {}) {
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
      const prefix = operationId ? "artifacts/" + safeSegment(operationId) : "artifacts";
      const relativePath = prefix + "/" + segments.join("/");
      const written = await persist(relativePath, content);
      if (written) {
        artifacts.push({
          path: relativePath,
          mediaType,
          operationId,
          size: typeof content === "string" ? Buffer.byteLength(content) : content.byteLength
        });
      }
      return written;
    },
    async finalize({ status = "success", result, error } = {}) {
      if (finalized) return false;
      if (!["success", "failure", "cancelled"].includes(status)) throw new TypeError("Run status must be success, failure or cancelled.");
      if (result !== undefined) await writeResult("command/result.json", result);
      let finalStatus = storageErrors.length ? "failure" : status;
      const completedAt = new Date().toISOString();
      const createManifest = (count = eventCount + 1) => ({
        schemaVersion: 1,
        runId,
        command: command.trim(),
        metadata: sanitize(metadata, redact),
        startedAt,
        completedAt,
        durationMs: Date.parse(completedAt) - Date.parse(startedAt),
        status: finalStatus,
        eventCount: count,
        operations: [...operations.values()].map(record => sanitize(record, redact)),
        artifacts: sanitize(artifacts, redact),
        storageErrors: [...storageErrors]
      });
      let manifestWritten = await persist("manifest.json", serialize(createManifest(), redact));
      if (!manifestWritten) {
        finalStatus = "failure";
        manifestWritten = await persist("manifest.json", serialize(createManifest(), redact));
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
        const rewritten = await persist("manifest.json", serialize(createManifest(eventCount), redact));
        if (!rewritten) {
          finalStatus = "failure";
          await persist("manifest.json", serialize(createManifest(eventCount), redact));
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
