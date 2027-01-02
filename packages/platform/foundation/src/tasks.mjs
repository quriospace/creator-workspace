import { randomUUID } from "node:crypto";
import { publishPlatformEvent } from "./events.mjs";

/**
 * Create a task scope. A task stores only its immediate parent; consumers can
 * reconstruct the complete ancestry from task.started events.
 */
export function createPlatformTask({ events, taskId = randomUUID(), parent = null, source = "platform" } = {}) {
  if (typeof taskId !== "string" || !taskId) throw new TypeError("Task ID is required.");
  if (parent !== null && (!parent || typeof parent.taskId !== "string")) {
    throw new TypeError("Task parent must be another platform task.");
  }
  if (typeof source !== "string" || !source.trim()) throw new TypeError("Task source is required.");
  const parentTaskId = parent?.taskId || null;
  let started = false;
  let finished = false;

  async function publish(type, data = {}, options = {}) {
    if (finished) throw new Error("Cannot publish from a finished task.");
    return publishPlatformEvent(events, {
      type,
      source: options.source || source,
      operationId: options.operationId ?? null,
      correlationId: options.correlationId ?? null,
      taskId,
      parentTaskId,
      data
    });
  }

  const scopedEvents = Object.freeze({
    child(options = {}) {
      return createPlatformTask({ events, parent: { taskId, parentTaskId }, source, ...options });
    },
    subscribe(listener) {
      if (!events || typeof events.subscribe !== "function") throw new Error("Task event subscription requires an event bus.");
      return events.subscribe(listener);
    },
    publish(input) {
      if (finished) throw new Error("Cannot publish from a finished task.");
      return publishPlatformEvent(events, { ...input, taskId, parentTaskId });
    },
    get closed() { return Boolean(events?.closed); }
  });

  return Object.freeze({
    taskId,
    events: scopedEvents,
    parentTaskId,
    child(options = {}) {
      return createPlatformTask({ events, parent: this, source, ...options });
    },
    async start(data = {}) {
      if (started) throw new Error("Task has already started.");
      started = true;
      return publish("task.started", data);
    },
    async output(stream, chunk, data = {}) {
      if (!["stdout", "stderr"].includes(stream)) throw new TypeError("Task output stream must be stdout or stderr.");
      if (typeof chunk !== "string") throw new TypeError("Task output chunk must be a string.");
      return publish("task.output", { ...data, stream, chunk });
    },
    async complete(data = {}) {
      if (!started || finished) throw new Error("Only a running task can complete.");
      const event = await publish("task.completed", data);
      finished = true;
      return event;
    },
    async fail(error, data = {}) {
      if (!started || finished) throw new Error("Only a running task can fail.");
      const event = await publish("task.failed", {
        ...data,
        message: error?.message || String(error || "Task failed.")
      });
      finished = true;
      return event;
    },
    async publish(type, data = {}, options = {}) {
      return publish(type, data, options);
    }
  });
}
